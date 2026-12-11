import { getMarketConfig } from '@argus/config';
import { decodeId, encodeId, type Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import { normalizeEmail } from '../crypto/normalize.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { Prisma, UserStatus } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { isActive } from '../penalties/penalty-rules.js';
import { normalizeMobile } from '../phone/phone-number.js';
import type { StaffRole } from '../staff/staff.guard.js';
import { maskEmail, maskPhone } from './masking.js';

export const USER_PAGE_SIZE = 50;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PHONE = /^\+?[\d\s()-]{7,20}$/;
/** Görünen ad araması en az bu kadar karakterle yapılır (tam tablo taramasını sınırlar). */
const NAME_MIN = 3;
/** Uyuşmazlığın açık sayıldığı durumlar (karar uygulanmadan önce). */
const OPEN_DISPUTE = [
  'AWAITING_SELLER',
  'RETURN_PENDING',
  'RETURN_IN_TRANSIT',
  'AWAITING_INSPECTION',
  'IN_ARBITRATION',
  'DECIDED',
] as const;

export interface UserSearch {
  readonly q?: string | undefined;
  readonly status?: UserStatus | undefined;
  readonly staffOnly?: boolean | undefined;
  readonly page: number;
}

export interface RolesInput {
  readonly roles: readonly StaffRole[];
  readonly markets: readonly Market[];
}

const notFound = () => new AppException('common.errors.notFound', HttpStatus.NOT_FOUND);

/**
 * Personel için kullanıcı yönetimi (Faz 8a, ADR-0052): arama, ayrıntı ve personel rolleri.
 * Kişisel veri maskeli döner; ayrıntı görüntüleme ve rol değişikliği denetim kaydına yazılır.
 */
@Injectable()
export class StaffUsersService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly pii: PiiCrypto,
    private readonly audit: AuditService,
  ) {}

  /**
   * Arama: herkese açık kimlik veya UUID, tam e-posta, tam telefon (özetle eşleşir) ya da görünen
   * adın bir parçası. Sorgu yoksa en yeni kullanıcılar.
   */
  async search(market: Market, input: UserSearch) {
    const db = this.databases.db(market);
    const where: Prisma.UserWhereInput = {
      ...(input.status ? { status: input.status } : {}),
      ...(input.staffOnly ? { staffRoles: { isEmpty: false } } : {}),
      ...this.queryWhere(market, input.q?.trim() ?? ''),
    };
    const rows = await db.user.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: input.page * USER_PAGE_SIZE,
      take: USER_PAGE_SIZE + 1,
      select: {
        id: true,
        emailEnc: true,
        status: true,
        type: true,
        kycLevel: true,
        staffRoles: true,
        createdAt: true,
        profile: { select: { displayName: true } },
      },
    });
    return {
      items: rows.slice(0, USER_PAGE_SIZE).map((u) => ({
        id: u.id,
        publicId: encodeId(market, u.id),
        displayName: u.profile?.displayName ?? null,
        email: u.status === 'DELETED' ? null : maskEmail(this.pii.decrypt(market, u.emailEnc)),
        status: u.status,
        type: u.type,
        kycLevel: u.kycLevel,
        staffRoles: u.staffRoles,
        createdAt: u.createdAt.toISOString(),
      })),
      hasMore: rows.length > USER_PAGE_SIZE,
    };
  }

  async detail(
    market: Market,
    userId: string,
    actor: AuthUser,
    meta: RequestMeta,
    now = new Date(),
  ) {
    if (!UUID.test(userId)) throw notFound();
    const db = this.databases.db(market);
    const user = await db.user.findUnique({
      where: { id: userId },
      include: {
        profile: { select: { displayName: true } },
        business: {
          select: { status: true, legalName: true, submittedAt: true, reviewedAt: true },
        },
      },
    });
    if (!user) throw notFound();
    const [listings, activeListings, asBuyer, asSeller, openDisputes, penalties] =
      await Promise.all([
        db.listing.count({ where: { sellerId: userId } }),
        db.listing.count({ where: { sellerId: userId, status: 'ACTIVE' } }),
        db.order.count({ where: { buyerId: userId } }),
        db.order.count({ where: { sellerId: userId } }),
        db.dispute.count({
          where: {
            OR: [{ buyerId: userId }, { sellerId: userId }],
            status: { in: [...OPEN_DISPUTE] },
          },
        }),
        db.penalty.findMany({
          where: { userId },
          select: {
            level: true,
            reason: true,
            startsAt: true,
            endsAt: true,
            revokedAt: true,
            createdAt: true,
          },
        }),
      ]);
    await this.audit.record(db, market, {
      action: AUDIT_ACTIONS.staffUserViewed,
      actorId: actor.userId,
      targetId: userId,
      meta,
      metadata: { actorMarket: actor.market },
    });
    const deleted = user.status === 'DELETED';
    return {
      id: user.id,
      publicId: encodeId(market, user.id),
      displayName: user.profile?.displayName ?? null,
      market: user.market,
      locale: user.locale,
      type: user.type,
      status: user.status,
      until: user.restrictedUntil?.toISOString() ?? null,
      kycLevel: user.kycLevel,
      email: deleted ? null : maskEmail(this.pii.decrypt(market, user.emailEnc)),
      emailVerified: user.emailVerifiedAt !== null,
      phone: user.phoneEnc && !deleted ? maskPhone(this.pii.decrypt(market, user.phoneEnc)) : null,
      phoneVerified: user.phoneVerifiedAt !== null,
      identityVerified: user.identityVerifiedAt !== null,
      twoFactorEnabled: user.totpEnabledAt !== null,
      createdAt: user.createdAt.toISOString(),
      deletionScheduledFor: user.deletionScheduledFor?.toISOString() ?? null,
      staffRoles: user.staffRoles,
      staffMarkets: user.staffMarkets,
      business: user.business
        ? {
            status: user.business.status,
            legalName: user.business.legalName,
            submittedAt: user.business.submittedAt?.toISOString() ?? null,
            reviewedAt: user.business.reviewedAt?.toISOString() ?? null,
          }
        : null,
      counts: {
        listings,
        activeListings,
        ordersAsBuyer: asBuyer,
        ordersAsSeller: asSeller,
        openDisputes,
        penalties: penalties.length,
        activePenalties: penalties.filter((p) => isActive(p, now)).length,
      },
    };
  }

  /**
   * Personel rollerini değiştirir (yalnızca ADMIN). Kendi rolünü değiştiremez (kendini kilitleme
   * ve yetki yükseltme yok; bu yüzden son ADMIN da düşürülemez). Rol yalnızca etkin ve 2FA'lı
   * hesaba verilir. ADMIN yalnızca yönettiği marketleri verip alır; diğerleri olduğu gibi kalır.
   */
  async setRoles(
    market: Market,
    userId: string,
    input: RolesInput,
    actor: AuthUser,
    meta: RequestMeta,
  ) {
    if (!UUID.test(userId)) throw notFound();
    if (actor.market === market && actor.userId === userId) {
      throw new AppException('staff.errors.selfRoles', HttpStatus.CONFLICT);
    }
    const actorUser = await this.databases
      .db(actor.market)
      .user.findUnique({ where: { id: actor.userId }, select: { staffMarkets: true } });
    const managed = new Set(actorUser?.staffMarkets ?? []);
    if (input.markets.some((m) => !managed.has(m))) {
      throw new AppException('staff.errors.marketForbidden', HttpStatus.FORBIDDEN);
    }
    const db = this.databases.db(market);
    const user = await db.user.findUnique({
      where: { id: userId },
      select: { status: true, totpEnabledAt: true, staffRoles: true, staffMarkets: true },
    });
    if (!user) throw notFound();
    const roles = [...new Set(input.roles)];
    if (roles.length > 0 && user.status !== 'ACTIVE') {
      throw new AppException('staff.errors.userNotActive', HttpStatus.CONFLICT);
    }
    if (roles.length > 0 && !user.totpEnabledAt) {
      throw new AppException('staff.errors.twoFactorRequired', HttpStatus.CONFLICT);
    }
    const kept = user.staffMarkets.filter((m) => !managed.has(m));
    const markets = roles.length === 0 ? [] : [...new Set([...kept, ...input.markets])];
    if (roles.length > 0 && markets.length === 0) {
      throw new AppException('staff.errors.marketsRequired', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    await db.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { staffRoles: roles, staffMarkets: markets },
      });
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.staffRoleGranted,
        actorId: actor.userId,
        targetId: userId,
        meta,
        metadata: {
          roles,
          markets,
          previousRoles: user.staffRoles,
          previousMarkets: user.staffMarkets,
          actorMarket: actor.market,
          via: 'panel',
        },
      });
    });
    return { staffRoles: roles, staffMarkets: markets };
  }

  private queryWhere(market: Market, q: string): Prisma.UserWhereInput {
    if (!q) return {};
    const decoded = decodeId(q);
    if (decoded) return decoded.market === market ? { id: decoded.uuid } : { id: { in: [] } };
    if (UUID.test(q)) return { id: q.toLowerCase() };
    if (q.includes('@')) {
      return { emailHash: this.pii.hash(market, 'email', normalizeEmail(q)) };
    }
    if (PHONE.test(q)) {
      const phone = normalizeMobile(q, getMarketConfig(market).phoneRegion);
      return phone ? { phoneHash: this.pii.hash(market, 'phone', phone) } : { id: { in: [] } };
    }
    if (q.length < NAME_MIN) return { id: { in: [] } };
    return { profile: { displayName: { contains: q, mode: 'insensitive' } } };
  }
}
