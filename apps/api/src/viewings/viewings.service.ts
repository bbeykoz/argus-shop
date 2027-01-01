import { getMarketConfig, isViewingTime } from '@argus/config';
import { formatDateTime } from '@argus/i18n';
import type { Locale, Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { AppException } from '../common/app.exception.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { reminderDue } from '../garage/garage-rules.js';
import { Prisma } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { listingCovers } from '../listings/listing-covers.js';
import { normalizeText } from '../listings/listing-rules.js';
import { BlocksService } from '../messaging/blocks.service.js';
import { ModerationRulesService } from '../moderation/moderation-rules.service.js';
import { blocking, scanFields } from '../moderation/scanner.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { StorageService } from '../storage/storage.service.js';
import type { ViewingPlanInput } from './viewings.schemas.js';

const HOUR_MS = 3_600_000;
/** Geçen randevu bu kadar gün görünür, sonra silinir. */
const KEEP_DAYS = 30;
/** Hesap sayfasında listelenen en fazla randevu. */
const MINE_MAX = 100;
/** Bir taramada bakılan en fazla randevu. */
const REMIND_BATCH = 2_000;
/** Randevusu duran ilan: satılan, süresi dolan ya da yayından kalkan ilanınki iptal edilir. */
const LIVE = ['ACTIVE', 'RESERVED', 'PENDING_REVIEW'] as const;

const notFound = () => new AppException('common.errors.notFound', HttpStatus.NOT_FOUND);
const invalid = (field: string, code: string) =>
  new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
    fields: [{ field, code }],
  });
const conflict = (key: 'viewingTaken' | 'viewingExists' | 'viewingClash') =>
  new AppException(`listing.errors.${key}`, HttpStatus.CONFLICT);

type ViewingType = 'viewingBooked' | 'viewingCancelled' | 'viewingReminder';

export interface ViewingView {
  readonly id: string;
  readonly role: 'BUYER' | 'SELLER';
  readonly startsAt: string;
  readonly listing: {
    readonly id: string;
    readonly title: string;
    readonly cover: string | null;
  };
  /** Karşı tarafın görünen adı. */
  readonly person: string;
  /** Buluşma notu (adres, tarif). */
  readonly note: string | null;
}

/**
 * Ev gezme randevusu (ADR-0149). Satıcı ilanına gezme saatlerini açar, telefonu doğrulanmış alıcı
 * birini seçer; randevu anında kesinleşir. Buluşma notu şifreli durur, yalnızca randevu alan görür.
 */
@Injectable()
export class ViewingsService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly catalog: CatalogService,
    private readonly rules: ModerationRulesService,
    private readonly blocks: BlocksService,
    private readonly notifications: NotificationsService,
    private readonly storage: StorageService,
    private readonly pii: PiiCrypto,
  ) {}

  /** İlan sayfasındaki boş saatler; herkese açık. */
  async open(market: Market, listingId: string, now = new Date()) {
    const { viewings } = getMarketConfig(market);
    if (!viewings.enabled) return { slotMinutes: viewings.slotMinutes, slots: [] };
    const slots = await this.databases.db(market).viewingSlot.findMany({
      where: {
        listingId,
        buyerId: null,
        startsAt: { gte: new Date(now.getTime() + viewings.noticeHours * HOUR_MS) },
        listing: { status: 'ACTIVE' },
      },
      orderBy: { startsAt: 'asc' },
      select: { id: true, startsAt: true },
    });
    return {
      slotMinutes: viewings.slotMinutes,
      slots: slots.map(({ id, startsAt }) => ({ id, startsAt: startsAt.toISOString() })),
    };
  }

  /** Satıcının saat ekranı: açık saatler, alınmış olanlar ve buluşma notu. */
  async plan(auth: AuthUser, listingId: string, now = new Date()) {
    const listing = await this.ownListing(auth, listingId);
    const slots = await this.databases.db(auth.market).viewingSlot.findMany({
      where: { listingId, startsAt: { gt: now } },
      orderBy: { startsAt: 'asc' },
      select: { startsAt: true, buyerId: true },
    });
    return {
      listing: { id: listing.id, title: listing.title },
      note: this.note(auth.market, listing.viewingPlan?.noteEnc),
      slots: slots.map(({ startsAt, buyerId }) => ({
        startsAt: startsAt.toISOString(),
        booked: buyerId !== null,
      })),
    };
  }

  /** Boş saatleri verilen listeyle değiştirir; alınmış randevuya dokunmaz. */
  async savePlan(
    auth: AuthUser,
    locale: Locale,
    listingId: string,
    input: ViewingPlanInput,
    now = new Date(),
  ): Promise<void> {
    const { market } = auth;
    const { viewings, timeZone } = getMarketConfig(market);
    const listing = await this.ownListing(auth, listingId);
    if (listing.status !== 'ACTIVE') {
      throw new AppException('listing.errors.viewingInactive', HttpStatus.CONFLICT);
    }
    const note = normalizeText(input.note ?? '');
    if (note.length > viewings.noteMax) throw invalid('note', 'too_big');
    await this.assertClean(market, locale, note);
    const times = [...new Set(input.times.map((time) => Date.parse(time)))].map(
      (time) => new Date(time),
    );
    if (!times.every((time) => isViewingTime(time, viewings, timeZone, now))) {
      throw invalid('times', 'invalid_value');
    }
    await this.databases.db(market).$transaction(async (tx) => {
      // Aynı anda gelen iki kayıt sınırı birlikte geçmesin.
      await tx.$queryRaw(Prisma.sql`
        SELECT "id" FROM "Listing" WHERE "id" = ${listingId}::uuid FOR UPDATE`);
      await tx.viewingSlot.deleteMany({
        where: { listingId, buyerId: null, startsAt: { notIn: times } },
      });
      const booked = await tx.viewingSlot.count({
        where: { listingId, buyerId: { not: null }, startsAt: { gt: now, notIn: times } },
      });
      if (times.length + booked > viewings.maxSlots) {
        throw new AppException('listing.errors.viewingTooMany', HttpStatus.CONFLICT, {
          values: { max: viewings.maxSlots },
        });
      }
      await tx.viewingSlot.createMany({
        data: times.map((startsAt) => ({ listingId, startsAt })),
        skipDuplicates: true,
      });
      const noteEnc = note ? this.pii.encrypt(market, note) : null;
      await tx.viewingPlan.upsert({
        where: { listingId },
        create: { listingId, noteEnc },
        update: { noteEnc },
      });
    });
  }

  /** Alıcı boş saati alır; ilan başına tek randevu, aynı saate ikinci randevu yok. */
  async book(auth: AuthUser, slotId: string, now = new Date()): Promise<void> {
    const { market, userId } = auth;
    const { viewings, messaging } = getMarketConfig(market);
    if (!viewings.enabled) throw notFound();
    const db = this.databases.db(market);
    const slot = await db.viewingSlot.findUnique({
      where: { id: slotId },
      include: { listing: { select: { id: true, title: true, sellerId: true, status: true } } },
    });
    if (!slot || slot.listing.status !== 'ACTIVE') throw notFound();
    const { listing, startsAt } = slot;
    if (listing.sellerId === userId) {
      throw new AppException('listing.errors.viewingOwn', HttpStatus.BAD_REQUEST);
    }
    const user = await db.user.findUnique({
      where: { id: userId },
      select: { kycLevel: true, profile: { select: { displayName: true } } },
    });
    if ((user?.kycLevel ?? 0) < messaging.minKycLevel) {
      throw new AppException('listing.errors.viewingPhone', HttpStatus.FORBIDDEN);
    }
    const { byA, byB } = await this.blocks.between(
      { market, userId },
      { market, userId: listing.sellerId },
    );
    if (byA || byB) throw new AppException('listing.errors.viewingBlocked', HttpStatus.FORBIDDEN);
    const hoursLeft = (startsAt.getTime() - now.getTime()) / HOUR_MS;
    if (hoursLeft < viewings.noticeHours) throw conflict('viewingTaken');

    await db.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`
        SELECT "id" FROM "User" WHERE "id" = ${userId}::uuid FOR UPDATE`);
      const active = await tx.viewingSlot.findMany({
        where: { buyerId: userId, startsAt: { gt: now } },
        select: { listingId: true, startsAt: true },
      });
      if (active.some((row) => row.listingId === listing.id)) throw conflict('viewingExists');
      const length = viewings.slotMinutes * 60_000;
      if (active.some((row) => Math.abs(row.startsAt.getTime() - startsAt.getTime()) < length)) {
        throw conflict('viewingClash');
      }
      if (active.length >= viewings.maxActive) {
        throw new AppException('listing.errors.viewingLimit', HttpStatus.CONFLICT, {
          values: { max: viewings.maxActive },
        });
      }
      const { count } = await tx.viewingSlot.updateMany({
        where: { id: slotId, buyerId: null },
        data: {
          buyerId: userId,
          bookedAt: now,
          // Yarınki randevu alınırken "24 saat kaldı" ayrıca gitmez.
          remindedHours: reminderDue(hoursLeft, null, viewings.remindHours),
        },
      });
      if (count === 0) throw conflict('viewingTaken');
    });
    await this.notify(market, listing.sellerId, 'viewingBooked', {
      title: listing.title,
      person: user?.profile?.displayName ?? '',
      startsAt,
    });
  }

  /** Alıcı vazgeçince saat yeniden açılır; satıcı iptal edince saat kalkar. Karşı taraf öğrenir. */
  async cancel(auth: AuthUser, slotId: string, now = new Date()): Promise<void> {
    const { market, userId } = auth;
    const db = this.databases.db(market);
    const slot = await db.viewingSlot.findFirst({
      where: {
        id: slotId,
        startsAt: { gt: now },
        buyerId: { not: null },
        OR: [{ buyerId: userId }, { listing: { sellerId: userId } }],
      },
      include: { listing: { select: { title: true, sellerId: true } } },
    });
    if (!slot?.buyerId) throw notFound();
    const { buyerId, startsAt, listing } = slot;
    const byBuyer = buyerId === userId;
    const where = { id: slotId, buyerId };
    const { count } = byBuyer
      ? await db.viewingSlot.updateMany({
          where,
          data: { buyerId: null, bookedAt: null, remindedHours: null },
        })
      : await db.viewingSlot.deleteMany({ where });
    if (count === 0) return;
    await this.notify(market, byBuyer ? listing.sellerId : buyerId, 'viewingCancelled', {
      title: listing.title,
      person: '',
      startsAt,
    });
  }

  /** Kullanıcının gelecek randevuları, iki taraftan; `listingId` verilirse yalnızca o ilandaki. */
  async mine(auth: AuthUser, listingId?: string, now = new Date()) {
    const { market, userId } = auth;
    const db = this.databases.db(market);
    const { viewings } = getMarketConfig(market);
    const party = { select: { profile: { select: { displayName: true } } } } as const;
    const rows = await db.viewingSlot.findMany({
      where: {
        // Süren randevu da görünür.
        startsAt: { gt: new Date(now.getTime() - viewings.slotMinutes * 60_000) },
        buyerId: { not: null },
        ...(listingId ? { listingId } : {}),
        OR: [{ buyerId: userId }, { listing: { sellerId: userId } }],
      },
      orderBy: { startsAt: 'asc' },
      take: MINE_MAX,
      include: {
        buyer: party,
        listing: {
          select: {
            id: true,
            title: true,
            sellerId: true,
            seller: party,
            viewingPlan: { select: { noteEnc: true } },
          },
        },
      },
    });
    const covers = await listingCovers(
      db,
      this.storage,
      rows.map((row) => row.listingId),
    );
    return {
      slotMinutes: viewings.slotMinutes,
      items: rows.map(({ id, startsAt, buyerId, buyer, listing }): ViewingView => {
        const role = buyerId === userId ? 'BUYER' : 'SELLER';
        return {
          id,
          role,
          startsAt: startsAt.toISOString(),
          listing: {
            id: listing.id,
            title: listing.title,
            cover: covers.get(listing.id) ?? null,
          },
          person: (role === 'BUYER' ? listing.seller : buyer)?.profile?.displayName ?? '',
          note: this.note(market, listing.viewingPlan?.noteEnc),
        };
      }),
    };
  }

  /**
   * Yaklaşan randevuları iki tarafa hatırlatır, ilanı yayından kalkanı iptal eder, geçmişi siler.
   * Tekrar çalıştırılabilir: hatırlatma önce işaretlenir, sonra gönderilir.
   */
  async remind(market: Market, now = new Date()): Promise<number> {
    const { viewings } = getMarketConfig(market);
    const db = this.databases.db(market);
    await db.viewingSlot.deleteMany({
      where: {
        OR: [
          { buyerId: null, startsAt: { lt: now } },
          { startsAt: { lt: new Date(now.getTime() - KEEP_DAYS * 24 * HOUR_MS) } },
        ],
      },
    });
    if (!viewings.enabled) return 0;
    const horizon = new Date(now.getTime() + Math.max(...viewings.remindHours) * HOUR_MS);
    const rows = await db.viewingSlot.findMany({
      where: {
        buyerId: { not: null },
        startsAt: { gt: now },
        OR: [{ startsAt: { lte: horizon } }, { listing: { status: { notIn: [...LIVE] } } }],
      },
      orderBy: { startsAt: 'asc' },
      take: REMIND_BATCH,
      include: { listing: { select: { title: true, sellerId: true, status: true } } },
    });
    let sent = 0;
    for (const { id, buyerId, startsAt, remindedHours, listing } of rows) {
      if (!buyerId) continue;
      if (!LIVE.some((status) => status === listing.status)) {
        const { count } = await db.viewingSlot.deleteMany({ where: { id, buyerId } });
        if (count === 0) continue;
        await this.notify(market, buyerId, 'viewingCancelled', {
          title: listing.title,
          person: '',
          startsAt,
        });
        sent += 1;
        continue;
      }
      const hoursLeft = (startsAt.getTime() - now.getTime()) / HOUR_MS;
      const step = reminderDue(hoursLeft, remindedHours, viewings.remindHours);
      if (step === null) continue;
      const { count } = await db.viewingSlot.updateMany({
        where: { id, buyerId, remindedHours },
        data: { remindedHours: step },
      });
      if (count === 0) continue;
      for (const userId of [buyerId, listing.sellerId]) {
        await this.notify(market, userId, 'viewingReminder', {
          title: listing.title,
          person: '',
          startsAt,
        });
        sent += 1;
      }
    }
    return sent;
  }

  // --- Yardımcılar ---------------------------------------------------------------------------

  /** Randevu açılabilen kategorideki kendi ilanı. */
  private async ownListing(auth: AuthUser, listingId: string) {
    const { viewings } = getMarketConfig(auth.market);
    if (!viewings.enabled) throw notFound();
    const listing = await this.databases.db(auth.market).listing.findUnique({
      where: { id: listingId },
      select: {
        id: true,
        title: true,
        sellerId: true,
        status: true,
        categoryId: true,
        viewingPlan: { select: { noteEnc: true } },
      },
    });
    if (!listing || listing.sellerId !== auth.userId) throw notFound();
    const keys = await this.catalog.keysById(auth.market, [listing.categoryId]);
    const key = keys.get(listing.categoryId) ?? '';
    const allowed = viewings.categories.some((root) => key === root || key.startsWith(`${root}.`));
    if (!allowed) throw notFound();
    return listing;
  }

  private note(market: Market, encrypted: string | null | undefined): string | null {
    return encrypted ? this.pii.decrypt(market, encrypted) : null;
  }

  /** Telefon, IBAN ve bağlantı nota yazılmaz; konuşma ve ödeme platformda kalır. */
  private async assertClean(market: Market, locale: Locale, note: string): Promise<void> {
    if (!note) return;
    const scan = scanFields(
      [{ field: 'note', text: note }],
      locale,
      await this.rules.ruleSet(market),
    );
    if (blocking(scan) || scan.terms.length > 0) {
      throw new AppException('listing.errors.viewingNote', HttpStatus.BAD_REQUEST, {
        fields: [{ field: 'note', code: 'contact_info' }],
      });
    }
  }

  /** Tarih, alıcının dilinde ve marketin saat diliminde metne yazılır. */
  private async notify(
    market: Market,
    userId: string,
    type: ViewingType,
    data: { readonly title: string; readonly person: string; readonly startsAt: Date },
  ): Promise<void> {
    const user = await this.databases.db(market).user.findUnique({
      where: { id: userId },
      select: { locale: true },
    });
    if (!user) return;
    const { timeZone } = getMarketConfig(market);
    await this.notifications.notifySafely(
      { market, userId },
      {
        type,
        data: {
          listingTitle: data.title,
          person: data.person,
          when: formatDateTime(data.startsAt, user.locale, timeZone),
        },
      },
    );
  }
}
