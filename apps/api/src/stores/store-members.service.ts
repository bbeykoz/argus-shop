import { createHash, randomInt } from 'node:crypto';
import { getMarketConfig } from '@argus/config';
import type { MessageKey } from '@argus/i18n';
import { decodeId, encodeId, type Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import { Prisma, type StoreMember } from '../generated/prisma/client.js';
import { DatabaseRouter, type Database } from '../infra/database-router.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { addDays, seatLimit } from './store-plan.js';

type Tx = Prisma.TransactionClient;

/** Davet kodu alfabesi (Crockford base32: I, L, O, U yok; elle yazımda karışmaz). */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CODE_LENGTH = 12;
export const ACTIVITY_PAGE_SIZE = 20;

/** Kullanıcının yazdığı kodu sadeleştirir: büyük harf, tire ve boşluk yok. */
export function normalizeInviteCode(value: string): string | null {
  const code = value.toUpperCase().replace(/[\s-]/g, '');
  return code.length === CODE_LENGTH && [...code].every((c) => ALPHABET.includes(c)) ? code : null;
}

/** Yeni davet kodu, okunaklı gruplarla: `ABCD-EFGH-JKMN`. */
export function newInviteCode(): string {
  const chars = Array.from({ length: CODE_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]);
  return [0, 4, 8].map((i) => chars.slice(i, i + 4).join('')).join('-');
}

export const hashInviteCode = (code: string) => createHash('sha256').update(code).digest('hex');

const fail = (key: MessageKey, status: HttpStatus) => new AppException(key, status);
const notFound = () => fail('common.errors.notFound', HttpStatus.NOT_FOUND);

/** Sahibin etkin planlarına göre koltuk sayısı. */
async function seatsOf(db: Database | Tx, market: Market, ownerId: string, now: Date) {
  const subscriptions = await db.storeSubscription.findMany({
    where: { userId: ownerId, cancelledAt: null, endsAt: { gt: now } },
    select: { plan: true },
  });
  return seatLimit(
    getMarketConfig(market).stores,
    subscriptions.map((s) => s.plan),
  );
}

/**
 * Çalışan koltuğunda mı: koltuk sayısı azalınca (plan bitti, daha küçük plan) ilk katılanlar
 * kalır, sonrakiler mağaza adına işlem yapamaz.
 */
export async function hasSeat(
  db: Database | Tx,
  market: Market,
  member: Pick<StoreMember, 'id' | 'ownerId' | 'joinedAt'>,
  now: Date,
): Promise<boolean> {
  const [seats, ahead] = await Promise.all([
    seatsOf(db, market, member.ownerId, now),
    db.storeMember.count({
      where: {
        ownerId: member.ownerId,
        OR: [
          { joinedAt: { lt: member.joinedAt } },
          { joinedAt: member.joinedAt, id: { lt: member.id } },
        ],
      },
    }),
  ]);
  return ahead < seats;
}

/**
 * Mağaza çalışanları (Faz 8f, ADR-0058). Sahip tek kullanımlık davet kodu üretir ve kendisi
 * iletir; çalışan kendi hesabında kodu girerek katılır (e-posta ile arama yok: hesabın varlığı
 * sızmaz). Bekleyen davetler de koltuk sayar. Çalışan çıkarılınca veya ayrılınca mağaza adına
 * gerçek zamanlı bağlantıları kesilir; etkinlik kaydı kalır.
 */
@Injectable()
export class StoreMembersService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly audit: AuditService,
    private readonly realtime: RealtimePublisher,
  ) {}

  /** Sahibin ekip ekranı: koltuk, çalışanlar, bekleyen davetler. */
  async team(auth: AuthUser, now = new Date()) {
    const market = auth.market;
    const db = this.databases.db(market);
    const [seats, members, invites] = await Promise.all([
      seatsOf(db, market, auth.userId, now),
      db.storeMember.findMany({
        where: { ownerId: auth.userId },
        orderBy: [{ joinedAt: 'asc' }, { id: 'asc' }],
      }),
      this.pendingInvites(db, auth.userId, now),
    ]);
    const names = await this.names(
      db,
      members.map((m) => m.userId),
    );
    return {
      seats: { limit: seats, used: members.length + invites.length },
      members: members.map((m, index) => ({
        id: encodeId(market, m.userId),
        name: names.get(m.userId) ?? null,
        joinedAt: m.joinedAt.toISOString(),
        active: index < seats,
      })),
      invites: invites.map((i) => ({
        id: encodeId(market, i.id),
        expiresAt: i.expiresAt.toISOString(),
        createdAt: i.createdAt.toISOString(),
      })),
    };
  }

  /** Davet kodu üretir; kod yalnızca bu yanıtta görünür (özeti saklanır). */
  async invite(auth: AuthUser, meta: RequestMeta, now = new Date()) {
    const market = auth.market;
    const db = this.databases.db(market);
    const store = await db.store.findUnique({
      where: { userId: auth.userId },
      select: { userId: true },
    });
    if (!store) throw fail('profile.errors.storeRequired', HttpStatus.CONFLICT);
    const code = newInviteCode();
    const invite = await db.$transaction(async (tx) => {
      await this.lockOwner(tx, auth.userId);
      const [seats, members, pending] = await Promise.all([
        seatsOf(tx, market, auth.userId, now),
        tx.storeMember.count({ where: { ownerId: auth.userId } }),
        tx.storeInvite.count({
          where: { ownerId: auth.userId, usedAt: null, expiresAt: { gt: now } },
        }),
      ]);
      if (members + pending >= seats) {
        throw fail('profile.errors.storeSeatsFull', HttpStatus.CONFLICT);
      }
      const created = await tx.storeInvite.create({
        data: {
          ownerId: auth.userId,
          codeHash: hashInviteCode(normalizeInviteCode(code)!),
          expiresAt: addDays(now, getMarketConfig(market).stores.inviteDays),
        },
      });
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.storeInviteCreated,
        actorId: auth.userId,
        targetId: created.id,
        meta,
      });
      return created;
    });
    return {
      id: encodeId(market, invite.id),
      code,
      expiresAt: invite.expiresAt.toISOString(),
    };
  }

  async revokeInvite(auth: AuthUser, publicId: string, meta: RequestMeta) {
    const decoded = decodeId(publicId);
    if (!decoded || decoded.market !== auth.market) throw notFound();
    const db = this.databases.db(auth.market);
    const { count } = await db.storeInvite.deleteMany({
      where: { id: decoded.uuid, ownerId: auth.userId, usedAt: null },
    });
    if (count === 0) throw notFound();
    await this.audit.record(db, auth.market, {
      action: AUDIT_ACTIONS.storeInviteRevoked,
      actorId: auth.userId,
      targetId: decoded.uuid,
      meta,
    });
  }

  /** Sahip çalışanı çıkarır. */
  async remove(auth: AuthUser, memberPublicId: string, meta: RequestMeta) {
    const decoded = decodeId(memberPublicId);
    if (!decoded || decoded.market !== auth.market) throw notFound();
    await this.detach(auth.market, auth.userId, decoded.uuid, {
      action: AUDIT_ACTIONS.storeMemberRemoved,
      actorId: auth.userId,
      targetId: decoded.uuid,
      meta,
    });
  }

  /** Çalışan kodla katılır. */
  async join(auth: AuthUser, value: string, meta: RequestMeta, now = new Date()) {
    const code = normalizeInviteCode(value);
    if (!code) throw fail('profile.errors.storeInviteInvalid', HttpStatus.UNPROCESSABLE_ENTITY);
    const market = auth.market;
    const db = this.databases.db(market);
    const invite = await db.storeInvite.findUnique({ where: { codeHash: hashInviteCode(code) } });
    if (!invite || invite.usedAt || invite.expiresAt <= now || invite.ownerId === auth.userId) {
      throw fail('profile.errors.storeInviteInvalid', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    const existing = await db.storeMember.findUnique({
      where: { ownerId_userId: { ownerId: invite.ownerId, userId: auth.userId } },
    });
    if (existing) throw fail('profile.errors.storeMemberExists', HttpStatus.CONFLICT);

    await db.$transaction(async (tx) => {
      await this.lockOwner(tx, invite.ownerId);
      const { count } = await tx.storeInvite.updateMany({
        where: { id: invite.id, usedAt: null },
        data: { usedAt: now, usedById: auth.userId },
      });
      if (count === 0) {
        throw fail('profile.errors.storeInviteInvalid', HttpStatus.UNPROCESSABLE_ENTITY);
      }
      // Davet koltuğu zaten ayırmıştı; plan sonradan bittiyse veya küçüldüyse yine dolu olabilir.
      const [seats, members] = await Promise.all([
        seatsOf(tx, market, invite.ownerId, now),
        tx.storeMember.count({ where: { ownerId: invite.ownerId } }),
      ]);
      if (members >= seats) throw fail('profile.errors.storeSeatsFull', HttpStatus.CONFLICT);
      await tx.storeMember.create({
        data: { ownerId: invite.ownerId, userId: auth.userId, joinedAt: now },
      });
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.storeMemberJoined,
        actorId: auth.userId,
        targetId: invite.ownerId,
        meta,
      });
    });
    return { owner: encodeId(market, invite.ownerId) };
  }

  /** Çalışanın üye olduğu mağazalar (mağaza adına geçiş menüsü). */
  async memberships(auth: AuthUser, now = new Date()) {
    const market = auth.market;
    const db = this.databases.db(market);
    const rows = await db.storeMember.findMany({
      where: { userId: auth.userId },
      orderBy: { joinedAt: 'asc' },
    });
    const stores = await db.store.findMany({
      where: { userId: { in: rows.map((r) => r.ownerId) } },
      select: { userId: true, slug: true, name: true },
    });
    return {
      items: await Promise.all(
        rows.map(async (row) => {
          const store = stores.find((s) => s.userId === row.ownerId);
          return {
            owner: encodeId(market, row.ownerId),
            store: store ? { slug: store.slug, name: store.name } : null,
            joinedAt: row.joinedAt.toISOString(),
            active: await hasSeat(db, market, row, now),
          };
        }),
      ),
    };
  }

  /** Çalışan mağazadan ayrılır. */
  async leave(auth: AuthUser, ownerPublicId: string, meta: RequestMeta) {
    const decoded = decodeId(ownerPublicId);
    if (!decoded || decoded.market !== auth.market) throw notFound();
    await this.detach(auth.market, decoded.uuid, auth.userId, {
      action: AUDIT_ACTIONS.storeMemberLeft,
      actorId: auth.userId,
      targetId: decoded.uuid,
      meta,
    });
  }

  /** Sahibin etkinlik kaydı: çalışanların mağaza adına işlemleri (`page` sıfırdan). */
  async activity(auth: AuthUser, page: number) {
    const market = auth.market;
    const db = this.databases.db(market);
    const rows = await db.storeActivity.findMany({
      where: { ownerId: auth.userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: page * ACTIVITY_PAGE_SIZE,
      take: ACTIVITY_PAGE_SIZE + 1,
    });
    const items = rows.slice(0, ACTIVITY_PAGE_SIZE);
    const names = await this.names(db, [...new Set(items.map((r) => r.actorId))]);
    return {
      items: items.map((r) => ({
        id: encodeId(market, r.id),
        actor: { id: encodeId(market, r.actorId), name: names.get(r.actorId) ?? null },
        action: r.action,
        // İlan kimliği hamdır (ilan adresleri); sohbet ve teklif genel kimlikle.
        target: r.targetId
          ? r.action.startsWith('listing.')
            ? r.targetId
            : encodeId(market, r.targetId)
          : null,
        createdAt: r.createdAt.toISOString(),
      })),
      hasMore: rows.length > ACTIVITY_PAGE_SIZE,
    };
  }

  private async detach(
    market: Market,
    ownerId: string,
    userId: string,
    entry: Parameters<AuditService['record']>[2],
  ) {
    const db = this.databases.db(market);
    const { count } = await db.storeMember.deleteMany({ where: { ownerId, userId } });
    if (count === 0) throw notFound();
    await this.audit.record(db, market, entry);
    this.realtime.disconnectMember(encodeId(market, ownerId), userId);
  }

  private pendingInvites(db: Database, ownerId: string, now: Date) {
    return db.storeInvite.findMany({
      where: { ownerId, usedAt: null, expiresAt: { gt: now } },
      orderBy: { createdAt: 'desc' },
    });
  }

  /** Sahip satırı kilidi: eş zamanlı davet ve katılım koltuk sayısını aşamaz. */
  private async lockOwner(tx: Tx, ownerId: string) {
    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "User" WHERE "id" = ${ownerId}::uuid FOR UPDATE`,
    );
  }

  private async names(db: Database, userIds: readonly string[]) {
    if (userIds.length === 0) return new Map<string, string>();
    const profiles = await db.profile.findMany({
      where: { userId: { in: [...userIds] } },
      select: { userId: true, displayName: true },
    });
    return new Map(profiles.map((p) => [p.userId, p.displayName]));
  }
}
