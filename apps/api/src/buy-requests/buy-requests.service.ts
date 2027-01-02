import { getMarketConfig } from '@argus/config';
import { decodeId, encodeId, type Currency, type Locale, type Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { AppException } from '../common/app.exception.js';
import { Prisma, type BuyRequest } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { normalizeLine, normalizeText } from '../listings/listing-rules.js';
import { ListingsService } from '../listings/listings.service.js';
import { BlocksService } from '../messaging/blocks.service.js';
import { ModerationRulesService } from '../moderation/moderation-rules.service.js';
import { blocking, scanFields } from '../moderation/scanner.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PlacesService } from '../places/places.service.js';
import { maskName } from '../reviews/review-rules.js';
import { VISIBLE_STATUSES } from '../stores/stores.service.js';
import type { BuyRequestInput } from './buy-requests.schemas.js';

/** Herkese açık listede bir sayfa. */
export const BUY_REQUESTS_PAGE = 24;
/** Ayrıntı sayfasında gösterilen en fazla öneri. */
export const OFFERS_MAX = 48;
/** Satıcıya önerebileceği en fazla bu kadar ilanı listelenir. */
export const OFFERABLE_MAX = 24;
const MINE_MAX = 100;

const DAY_MS = 86_400_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const notFound = () => new AppException('common.errors.notFound', HttpStatus.NOT_FOUND);
const invalid = (field: string, code: string) =>
  new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
    fields: [{ field, code }],
  });
const fail = (key: 'disabled' | 'phoneRequired' | 'blocked', status = HttpStatus.FORBIDDEN) =>
  new AppException(`buyRequest.errors.${key}`, status);

/** Ekrandaki durum: süresi dolan alım ilanı ayrı bir kayıt durumu taşımaz. */
export type BuyRequestState = 'ACTIVE' | 'EXPIRED' | 'CLOSED' | 'HIDDEN';

export const stateOf = (
  request: Pick<BuyRequest, 'status' | 'expiresAt'>,
  now: Date,
): BuyRequestState =>
  request.status === 'ACTIVE' && request.expiresAt <= now ? 'EXPIRED' : request.status;

/** Önerisi sayılan ilan yayındadır. */
const LIVE_OFFERS = { where: { listing: { status: 'ACTIVE' as const } } };
const WITH_COUNT = { _count: { select: { offers: LIVE_OFFERS } } } as const;
type Row = BuyRequest & { readonly _count: { readonly offers: number } };

/**
 * Alım ilanı (rakip farkı 6, ADR-0134): alıcı ne aradığını ve bütçesini yazar, satıcılar aynı
 * kategorideki yayında olan ilanlarını önerir. Öneri serbest metin taşımaz; alışveriş önerilen
 * ilanın sayfasında, Güvenli Öde ile sürer. Metin hemen yayınlanır, bu yüzden katı taranır.
 */
@Injectable()
export class BuyRequestsService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly catalog: CatalogService,
    private readonly places: PlacesService,
    private readonly listings: ListingsService,
    private readonly rules: ModerationRulesService,
    private readonly blocks: BlocksService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Yayındaki alım ilanları, yeniden eskiye; kök kategori başına sayılarla. */
  async list(market: Market, locale: Locale, categoryId?: string, page = 0, now = new Date()) {
    const empty = { enabled: false, total: 0, roots: {}, items: [], nextPage: null };
    if (!getMarketConfig(market).buyRequests.enabled) return empty;
    const db = this.databases.db(market);
    const subtree = categoryId ? await this.catalog.subtree(market, categoryId) : undefined;
    if (subtree === null) throw notFound();
    const where = {
      status: 'ACTIVE' as const,
      expiresAt: { gt: now },
      buyer: { status: { in: [...VISIBLE_STATUSES] } },
      ...(subtree ? { categoryId: { in: subtree } } : {}),
    };
    const [total, rows, roots] = await Promise.all([
      db.buyRequest.count({ where }),
      db.buyRequest.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: page * BUY_REQUESTS_PAGE,
        take: BUY_REQUESTS_PAGE + 1,
        include: WITH_COUNT,
      }),
      db.$queryRaw<{ root: string; count: number }[]>`
        SELECT split_part(c."path", '/', 2) AS "root", count(*)::int AS "count"
        FROM "BuyRequest" r
        JOIN "Category" c ON c."id" = r."categoryId"
        JOIN "User" u ON u."id" = r."buyerId"
        WHERE r."status" = 'ACTIVE' AND r."expiresAt" > ${now}
          AND u."status" IN ('ACTIVE', 'RESTRICTED')
        GROUP BY 1`,
    ]);
    return {
      enabled: true,
      total,
      roots: Object.fromEntries(roots.map((row) => [row.root, row.count])),
      items: await this.cards(market, locale, rows.slice(0, BUY_REQUESTS_PAGE), now),
      nextPage: rows.length > BUY_REQUESTS_PAGE ? page + 1 : null,
    };
  }

  /** Herkese açık ayrıntı. Kapanan ve süresi dolan alım ilanı okunur, öneri almaz. */
  async one(market: Market, locale: Locale, publicId: string, now = new Date()) {
    const request = await this.visible(market, publicId);
    const db = this.databases.db(market);
    const [[card], profile, offers] = await Promise.all([
      this.cards(market, locale, [request], now),
      db.profile.findUnique({
        where: { userId: request.buyerId },
        select: { displayName: true },
      }),
      db.buyRequestOffer.findMany({
        where: {
          requestId: request.id,
          listing: { status: 'ACTIVE', seller: { status: { in: [...VISIBLE_STATUSES] } } },
        },
        orderBy: [{ createdAt: 'desc' }, { listingId: 'desc' }],
        take: OFFERS_MAX,
        include: { listing: true },
      }),
    ]);
    return {
      ...card!,
      description: request.description,
      author: maskName(profile?.displayName ?? ''),
      offers: await this.listings.cards(
        market,
        locale,
        offers.map((offer) => offer.listing),
      ),
    };
  }

  async create(auth: AuthUser, locale: Locale, input: BuyRequestInput, now = new Date()) {
    const { market, userId } = auth;
    const config = this.enabledConfig(market);
    await this.assertTrusted(auth);
    const category = await this.catalog.listingCategory(market, locale, input.categoryId);
    if (!category.leaf) throw invalid('categoryId', 'invalid_value');
    if (input.placeId) {
      const place = await this.places.find(market, input.placeId);
      if (place?.level !== 1) throw invalid('placeId', 'invalid_value');
    }
    const budget = input.budgetMinor ?? null;
    const rules = getMarketConfig(market);
    if (budget !== null && budget > rules.listing.maxPriceMinor) {
      throw invalid('budgetMinor', 'invalid_value');
    }
    const title = normalizeLine(input.title);
    const description = normalizeText(input.description ?? '');
    if (title.length === 0) throw invalid('title', 'too_small');
    if (title.length > config.titleMax) throw invalid('title', 'too_big');
    if (description.length > config.descriptionMax) throw invalid('description', 'too_big');
    await this.assertClean(market, locale, { title, description });

    const db = this.databases.db(market);
    const request = await db.$transaction(async (tx) => {
      await this.assertQuota(tx, auth, now);
      return tx.buyRequest.create({
        data: {
          buyerId: userId,
          categoryId: category.id,
          placeId: input.placeId ?? null,
          title,
          description,
          locale,
          budgetMinor: budget === null ? null : BigInt(budget),
          currency: rules.currency,
          expiresAt: new Date(now.getTime() + config.days * DAY_MS),
          createdAt: now,
        },
      });
    });
    return { id: encodeId(market, request.id) };
  }

  /**
   * Süresi dolan alım ilanını aynı metinle yeniden yayınlar: süre baştan başlar, liste başına
   * çıkar ve eski önerileri durur. Yeni ilan gibi sayılır ve bugünkü kurallarla yeniden taranır.
   */
  async renew(auth: AuthUser, locale: Locale, publicId: string, now = new Date()): Promise<void> {
    const { market, userId } = auth;
    const config = this.enabledConfig(market);
    const request = await this.find(market, publicId);
    if (request.buyerId !== userId) throw notFound();
    if (stateOf(request, now) !== 'EXPIRED') {
      throw new AppException('buyRequest.errors.notExpired', HttpStatus.CONFLICT);
    }
    await this.assertTrusted(auth);
    const category = await this.catalog.listingCategory(market, locale, request.categoryId);
    if (!category.leaf) throw invalid('categoryId', 'invalid_value');
    const { title, description } = request;
    await this.assertClean(market, request.locale, { title, description });
    await this.databases.db(market).$transaction(async (tx) => {
      await this.assertQuota(tx, auth, now);
      await tx.buyRequest.updateMany({
        where: { id: request.id, status: 'ACTIVE', expiresAt: { lte: now } },
        data: { createdAt: now, expiresAt: new Date(now.getTime() + config.days * DAY_MS) },
      });
    });
  }

  /** Alıcı aradığını buldu ya da vazgeçti; ikinci kapatma sessizce geçer. */
  async close(auth: AuthUser, publicId: string, now = new Date()): Promise<void> {
    const request = await this.find(auth.market, publicId);
    if (request.buyerId !== auth.userId) throw notFound();
    await this.databases.db(auth.market).buyRequest.updateMany({
      where: { id: request.id, status: 'ACTIVE' },
      data: { status: 'CLOSED', closedAt: now },
    });
  }

  /** Kullanıcının alım ilanları; gizlenende moderatörün gerekçesiyle. */
  async mine(auth: AuthUser, locale: Locale, now = new Date()) {
    const rows = await this.databases.db(auth.market).buyRequest.findMany({
      where: { buyerId: auth.userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: MINE_MAX,
      include: WITH_COUNT,
    });
    const notes = new Map(rows.map((row) => [encodeId(auth.market, row.id), row.moderationNote]));
    const cards = await this.cards(auth.market, locale, rows, now);
    return {
      items: cards.map((card) => ({
        ...card,
        note: card.state === 'HIDDEN' ? (notes.get(card.id) ?? null) : null,
      })),
    };
  }

  /**
   * Oturum açmış ziyaretçinin bu alım ilanındaki hâli: sahibi mi, değilse aynı kategoride
   * önerebileceği ilanları (önerdikleri işaretli).
   */
  async viewer(auth: AuthUser, locale: Locale, publicId: string, now = new Date()) {
    const request = await this.visible(auth.market, publicId);
    const mine = request.buyerId === auth.userId;
    if (mine || stateOf(request, now) !== 'ACTIVE') return { mine, listings: [] };
    const db = this.databases.db(auth.market);
    const [rows, offers] = await Promise.all([
      db.listing.findMany({
        where: { sellerId: auth.userId, status: 'ACTIVE', categoryId: request.categoryId },
        orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
        take: OFFERABLE_MAX,
      }),
      db.buyRequestOffer.findMany({
        where: { requestId: request.id, listing: { sellerId: auth.userId } },
        select: { listingId: true },
      }),
    ]);
    const offered = new Set(offers.map((offer) => offer.listingId));
    const cards = await this.listings.cards(auth.market, locale, rows);
    return {
      mine,
      listings: cards.map((card) => ({ ...card, offered: offered.has(card.id) })),
    };
  }

  /**
   * Satıcı kendi ilanını önerir. Alıcıya satıcı başına bir bildirim gider: aynı satıcının ikinci
   * önerisi yeniden bildirmez.
   */
  async offer(auth: AuthUser, publicId: string, listingId: string, now = new Date()) {
    const { market, userId } = auth;
    const config = this.enabledConfig(market);
    if (!UUID.test(listingId)) throw notFound();
    const request = await this.visible(market, publicId);
    if (request.buyerId === userId) {
      throw new AppException('buyRequest.errors.ownRequest', HttpStatus.BAD_REQUEST);
    }
    if (stateOf(request, now) !== 'ACTIVE') {
      throw new AppException('buyRequest.errors.notActive', HttpStatus.CONFLICT);
    }
    await this.assertTrusted(auth);
    const db = this.databases.db(market);
    const listing = await db.listing.findUnique({
      where: { id: listingId },
      select: { id: true, title: true, sellerId: true, status: true, categoryId: true },
    });
    if (!listing || listing.sellerId !== userId || listing.status !== 'ACTIVE') throw notFound();
    if (listing.categoryId !== request.categoryId) {
      throw new AppException('buyRequest.errors.otherCategory', HttpStatus.BAD_REQUEST);
    }
    const { byA, byB } = await this.blocks.between(
      { market, userId },
      { market, userId: request.buyerId },
    );
    if (byA || byB) throw fail('blocked');
    const first = await db.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`
        SELECT "id" FROM "User" WHERE "id" = ${userId}::uuid FOR UPDATE`);
      const [offered, today] = await Promise.all([
        tx.buyRequestOffer.findMany({
          where: { requestId: request.id, listing: { sellerId: userId } },
          select: { listingId: true },
        }),
        tx.buyRequestOffer.count({
          where: {
            listing: { sellerId: userId },
            createdAt: { gte: new Date(now.getTime() - DAY_MS) },
          },
        }),
      ]);
      if (offered.some((row) => row.listingId === listing.id)) return false;
      if (offered.length >= config.offersPerRequest) {
        throw new AppException('buyRequest.errors.tooManyOffers', HttpStatus.CONFLICT, {
          values: { max: config.offersPerRequest },
        });
      }
      if (today >= config.offersPerDay) {
        throw new AppException('buyRequest.errors.tooMany', HttpStatus.TOO_MANY_REQUESTS);
      }
      await tx.buyRequestOffer.create({
        data: { requestId: request.id, listingId: listing.id, createdAt: now },
      });
      return offered.length === 0;
    });
    if (first) {
      await this.notifications.notifySafely(
        { market, userId: request.buyerId },
        {
          type: 'buyRequestOffer',
          data: {
            requestId: encodeId(market, request.id),
            requestTitle: request.title,
            listingTitle: listing.title,
          },
          now,
        },
      );
    }
  }

  /** Satıcı önerisini geri alır; olmayan öneride sessizce geçer. */
  async withdraw(auth: AuthUser, publicId: string, listingId: string): Promise<void> {
    if (!UUID.test(listingId)) throw notFound();
    const request = await this.find(auth.market, publicId);
    await this.databases.db(auth.market).buyRequestOffer.deleteMany({
      where: { requestId: request.id, listingId, listing: { sellerId: auth.userId } },
    });
  }

  // --- Yardımcılar ---------------------------------------------------------------------------

  /** Alım ilanı yalnızca kendi marketinde bulunur; başka marketin kimliği 404. */
  private async find(market: Market, publicId: string): Promise<Row> {
    const decoded = decodeId(publicId);
    if (!decoded || decoded.market !== market || !UUID.test(decoded.uuid)) throw notFound();
    const request = await this.databases.db(market).buyRequest.findUnique({
      where: { id: decoded.uuid },
      include: WITH_COUNT,
    });
    if (!request) throw notFound();
    return request;
  }

  /** Gizlenen ya da sahibinin hesabı kapanan alım ilanı herkese kapalıdır. */
  private async visible(market: Market, publicId: string): Promise<Row> {
    const request = await this.find(market, publicId);
    const buyer = await this.databases.db(market).user.findUnique({
      where: { id: request.buyerId },
      select: { status: true },
    });
    if (request.status === 'HIDDEN' || !buyer || !VISIBLE_STATUSES.includes(buyer.status)) {
      throw notFound();
    }
    return request;
  }

  private enabledConfig(market: Market) {
    const config = getMarketConfig(market).buyRequests;
    if (!config.enabled) throw fail('disabled');
    return config;
  }

  /** Yayındaki ve bugün yayınlanan alım ilanı sınırları; kullanıcının satırını kilitler. */
  private async assertQuota(
    tx: Prisma.TransactionClient,
    { market, userId }: AuthUser,
    now: Date,
  ): Promise<void> {
    const config = getMarketConfig(market).buyRequests;
    // Aynı anda gelen istekler sınırı birlikte geçmesin (ilan kotasıyla aynı kilit).
    await tx.$queryRaw(Prisma.sql`
      SELECT "id" FROM "User" WHERE "id" = ${userId}::uuid FOR UPDATE`);
    const [active, today] = await Promise.all([
      tx.buyRequest.count({
        where: { buyerId: userId, status: 'ACTIVE', expiresAt: { gt: now } },
      }),
      tx.buyRequest.count({
        where: { buyerId: userId, createdAt: { gte: new Date(now.getTime() - DAY_MS) } },
      }),
    ]);
    if (active >= config.maxActive) {
      throw new AppException('buyRequest.errors.tooManyActive', HttpStatus.CONFLICT, {
        values: { max: config.maxActive },
      });
    }
    if (today >= config.perDay) {
      throw new AppException('buyRequest.errors.tooMany', HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  /** Mesaj göndermekle aynı güven eşiği. */
  private async assertTrusted({ market, userId }: AuthUser): Promise<void> {
    const user = await this.databases.db(market).user.findUnique({
      where: { id: userId },
      select: { kycLevel: true },
    });
    if ((user?.kycLevel ?? 0) < getMarketConfig(market).messaging.minKycLevel) {
      throw fail('phoneRequired');
    }
  }

  /** Eşleşen ifade söylenmez, yalnızca hangi alanda olduğu. */
  private async assertClean(
    market: Market,
    locale: Locale,
    texts: { readonly title: string; readonly description: string },
  ): Promise<void> {
    const rules = await this.rules.ruleSet(market);
    for (const field of ['title', 'description'] as const) {
      const scan = scanFields([{ field, text: texts[field] }], locale, rules);
      const block = blocking(scan);
      if (block?.type === 'contact') {
        throw new AppException('buyRequest.errors.contactInfo', HttpStatus.BAD_REQUEST, {
          values: { kind: block.kind },
          fields: [{ field, code: 'contact_info' }],
        });
      }
      if (block || scan.terms.length > 0) {
        throw new AppException('buyRequest.errors.prohibited', HttpStatus.BAD_REQUEST, {
          fields: [{ field, code: 'prohibited' }],
        });
      }
    }
  }

  private async cards(market: Market, locale: Locale, rows: readonly Row[], now: Date) {
    const ids = [...new Set(rows.map((row) => row.categoryId))];
    const categories = new Map(
      await Promise.all(
        ids.map(async (id) => [id, await this.category(market, locale, id)] as const),
      ),
    );
    return Promise.all(
      rows.map(async (row) => ({
        id: encodeId(market, row.id),
        title: row.title,
        locale: row.locale,
        category: categories.get(row.categoryId) ?? null,
        place: row.placeId ? await this.places.shortName(market, locale, row.placeId) : [],
        budget:
          row.budgetMinor === null
            ? null
            : { amountMinor: Number(row.budgetMinor), currency: row.currency as Currency },
        state: stateOf(row, now),
        offerCount: row._count.offers,
        createdAt: row.createdAt.toISOString(),
        expiresAt: row.expiresAt.toISOString(),
      })),
    );
  }

  /** Kategorinin kökten yaprağa yolu; markette kapatılan kategoride null. */
  private async category(market: Market, locale: Locale, id: string) {
    try {
      return (await this.catalog.listingCategory(market, locale, id)).path;
    } catch (error) {
      if (error instanceof AppException && error.getStatus() === 404) return null;
      throw error;
    }
  }
}
