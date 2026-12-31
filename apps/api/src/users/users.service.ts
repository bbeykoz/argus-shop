import { randomUUID } from 'node:crypto';
import { getMarketConfig, sellerLevel } from '@argus/config';
import { decodeId, encodeId, type Locale, type Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { isAway } from '../holiday/holiday-rules.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { PresenceService } from '../realtime/presence.service.js';
import { StorageService } from '../storage/storage.service.js';
import { ReviewStatsService } from '../reviews/review-stats.service.js';
import { StoreStatsService } from './store-stats.service.js';
import { computeBadges, computeTrustScore, TRUST_SELECT, trustFacts } from './trust.js';
import { pendingConsents } from '../legal/legal-documents.js';

/** Profil fotoğrafı türleri → uzantı. Boyutlandırma ve WebP dönüşümü Faz 2'de (sharp). */
export const AVATAR_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
} as const;
export type AvatarContentType = keyof typeof AVATAR_TYPES;
export const MAX_AVATAR_MEGABYTES = 5;
const MAX_AVATAR_BYTES = MAX_AVATAR_MEGABYTES * 1024 * 1024;
/** İmzalı görsel adresinin ömrü (CDN gelene kadar, Faz 2). */
const AVATAR_URL_TTL_SECONDS = 3600;

export interface ProfileUpdate {
  readonly displayName?: string | undefined;
  readonly bio?: string | null | undefined;
  readonly locale?: Locale | undefined;
  /** Çevrimiçi durumu başkalarına gösterilsin mi (Faz 6h). */
  readonly showOnlineStatus?: boolean | undefined;
}

const notFound = () => new AppException('common.errors.notFound', HttpStatus.NOT_FOUND);
const unauthorized = () => new AppException('common.errors.unauthorized', HttpStatus.UNAUTHORIZED);

/** Hesap ve profil: kendi hesabı (`/v1/me`), profil düzenleme, profil fotoğrafı, açık profil. */
/** Sohbet karşı tarafı ve engel listesi için profil özeti. */
export interface UserSummary {
  readonly id: string;
  readonly market: Market;
  readonly displayName: string;
  readonly avatarUrl: string | null;
  readonly available: boolean;
}

@Injectable()
export class UsersService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly pii: PiiCrypto,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    private readonly stats: StoreStatsService,
    private readonly presence: PresenceService,
    private readonly reviews: ReviewStatsService,
  ) {}

  /** Oturum sahibinin kendi hesabı. Kişisel veri yalnızca sahibine çözülür. */
  async me(auth: AuthUser) {
    const user = await this.databases.db(auth.market).user.findUnique({
      where: { id: auth.userId },
      include: { profile: true },
    });
    if (!user || user.status === 'DELETED') throw unauthorized();
    const [facts, rating, legalPending] = await Promise.all([
      this.facts(auth.market, user.id),
      this.reviews.forSeller(auth.market, user.id),
      pendingConsents(this.databases.db(auth.market), user.id),
    ]);
    const config = getMarketConfig(auth.market);
    const now = new Date();
    return {
      id: encodeId(auth.market, user.id),
      market: user.market,
      locale: user.locale,
      email: this.pii.decrypt(auth.market, user.emailEnc),
      emailVerified: user.emailVerifiedAt !== null,
      phone: user.phoneEnc ? this.pii.decrypt(auth.market, user.phoneEnc) : null,
      phoneVerified: user.phoneVerifiedAt !== null,
      twoFactorEnabled: user.totpEnabledAt !== null,
      // Google / Apple ile açılan hesabın şifresi olmayabilir (ADR-0121).
      hasPassword: user.passwordHash !== '',
      type: user.type,
      kycLevel: user.kycLevel,
      status: user.status,
      // Kısıtlama veya askının bitişi (boşsa süresiz); arayüzdeki hesap durumu bandı için (Faz 7h).
      statusUntil:
        user.status === 'RESTRICTED' || user.status === 'SUSPENDED'
          ? (user.restrictedUntil?.toISOString() ?? null)
          : null,
      deletionScheduledFor: user.deletionScheduledFor?.toISOString() ?? null,
      // Yeniden onay bekleyen yasal metinler (Faz 9a, ADR-0066): sitede kabul bandı.
      pendingConsents: legalPending,
      displayName: user.profile?.displayName ?? null,
      bio: user.profile?.bio ?? null,
      avatarUrl: await this.avatarUrl(user.profile?.avatarKey),
      showOnlineStatus: user.profile?.showOnlineStatus ?? true,
      badges: computeBadges(facts, config.newMemberDays, now),
      trustScore: computeTrustScore(facts, config.trustWeights, now, rating),
      // Yönetim paneli menüsü ve market seçici için (ADR-0017). Yetki yine her istekte
      // StaffGuard'da veritabanından denetlenir; bu alanlar yalnızca arayüz içindir.
      staffRoles: user.status === 'ACTIVE' ? user.staffRoles : [],
      staffMarkets: user.status === 'ACTIVE' ? user.staffMarkets : [],
      createdAt: user.createdAt,
    };
  }

  async updateProfile(auth: AuthUser, update: ProfileUpdate, meta: RequestMeta) {
    const db = this.databases.db(auth.market);
    const user = await this.activeUser(auth);
    await db.$transaction(async (tx) => {
      if (update.locale) {
        await tx.user.update({ where: { id: user.id }, data: { locale: update.locale } });
      }
      const profile = {
        ...(update.displayName !== undefined ? { displayName: update.displayName } : {}),
        ...(update.bio !== undefined ? { bio: update.bio || null } : {}),
        ...(update.showOnlineStatus !== undefined
          ? { showOnlineStatus: update.showOnlineStatus }
          : {}),
      };
      if (Object.keys(profile).length > 0) {
        await tx.profile.upsert({
          where: { userId: user.id },
          create: { userId: user.id, displayName: update.displayName ?? '', ...profile },
          update: profile,
        });
      }
      await this.audit.record(tx, auth.market, {
        action: AUDIT_ACTIONS.profileUpdated,
        actorId: user.id,
        targetId: user.id,
        meta,
        metadata: { fields: Object.keys(update) },
      });
    });
    if (update.showOnlineStatus !== undefined) {
      await this.presence.visibilityChanged(
        encodeId(auth.market, user.id),
        update.showOnlineStatus,
      );
    }
    return this.me(auth);
  }

  /** Profil fotoğrafı için süreli, imzalı yükleme adresi. */
  async createAvatarUpload(auth: AuthUser, contentType: AvatarContentType, size: number) {
    await this.activeUser(auth);
    if (!(contentType in AVATAR_TYPES) || size <= 0 || size > MAX_AVATAR_BYTES) {
      throw this.invalidAvatar();
    }
    const key = `${this.avatarPrefix(auth)}${randomUUID()}.${AVATAR_TYPES[contentType]}`;
    return this.storage.createUpload(key, contentType, size);
  }

  /** Yüklenen fotoğrafı profile bağlar; öncekini siler. */
  async setAvatar(auth: AuthUser, key: string, meta: RequestMeta) {
    const user = await this.activeUser(auth);
    const prefix = this.avatarPrefix(auth);
    if (!key.startsWith(prefix) || key.slice(prefix.length).includes('/')) {
      throw new AppException('profile.errors.avatarMissing', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    const object = await this.storage.head(key);
    if (!object) {
      throw new AppException('profile.errors.avatarMissing', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    if (!(object.contentType in AVATAR_TYPES) || object.size > MAX_AVATAR_BYTES) {
      throw this.invalidAvatar();
    }
    await this.replaceAvatar(auth, user.id, key, meta);
    return this.me(auth);
  }

  async removeAvatar(auth: AuthUser, meta: RequestMeta): Promise<void> {
    const user = await this.activeUser(auth);
    await this.replaceAvatar(auth, user.id, null, meta);
  }

  /**
   * Sohbet ve engel listeleri için hafif özet: yalnızca görünen ad ve avatar (Faz 9g-2). Güven
   * skoru ve istatistik hesaplanmaz. Hesap silinmiş veya askıdaysa `available: false`. Sonuç
   * girdiyle aynı sırada; market başına tek sorgu.
   */
  async summaries(
    parties: readonly { readonly market: Market; readonly userId: string }[],
  ): Promise<UserSummary[]> {
    const found = new Map<string, { displayName: string; avatarKey: string | null }>();
    await Promise.all(
      [...new Set(parties.map((p) => p.market))].map(async (market) => {
        const ids = [...new Set(parties.filter((p) => p.market === market).map((p) => p.userId))];
        const rows = await this.databases.db(market).user.findMany({
          where: { id: { in: ids }, status: { in: ['ACTIVE', 'RESTRICTED'] } },
          select: { id: true, profile: { select: { displayName: true, avatarKey: true } } },
        });
        for (const row of rows) {
          found.set(`${market}:${row.id}`, {
            displayName: row.profile?.displayName ?? '',
            avatarKey: row.profile?.avatarKey ?? null,
          });
        }
      }),
    );
    return Promise.all(
      parties.map(async ({ market, userId }) => {
        const id = encodeId(market, userId);
        const row = found.get(`${market}:${userId}`);
        if (!row) return { id, market, displayName: '', avatarUrl: null, available: false };
        return {
          id,
          market,
          displayName: row.displayName,
          avatarUrl: await this.avatarUrl(row.avatarKey),
          available: true,
        };
      }),
    );
  }

  /** Herkese açık profil. Kişisel veri (e-posta, telefon, ad soyad) içermez. */
  async publicProfile(publicId: string) {
    const decoded = decodeId(publicId);
    if (!decoded) throw notFound();
    const user = await this.databases.db(decoded.market).user.findUnique({
      where: { id: decoded.uuid },
      select: { status: true, type: true, awayUntil: true, profile: true },
    });
    if (!user || (user.status !== 'ACTIVE' && user.status !== 'RESTRICTED')) throw notFound();
    const id = encodeId(decoded.market, decoded.uuid);
    const now = new Date();
    const [facts, stats, rating, presence, store, followers] = await Promise.all([
      this.facts(decoded.market, decoded.uuid),
      this.stats.forSeller(decoded.market, decoded.uuid),
      this.reviews.forSeller(decoded.market, decoded.uuid),
      user.profile?.showOnlineStatus === false ? null : this.presence.status(id),
      this.activeStore(decoded.market, decoded.uuid, now),
      this.databases.db(decoded.market).sellerFollow.count({ where: { sellerId: decoded.uuid } }),
    ]);
    const config = getMarketConfig(decoded.market);
    return {
      id,
      market: decoded.market,
      displayName: user.profile?.displayName ?? '',
      bio: user.profile?.bio ?? null,
      avatarUrl: await this.avatarUrl(user.profile?.avatarKey),
      type: user.type,
      memberSince: facts.createdAt.toISOString(),
      badges: computeBadges(facts, config.newMemberDays, now),
      trustScore: computeTrustScore(facts, config.trustWeights, now, rating),
      // Mağaza istatistikleri (Faz 6h, ADR-0043) ve puan (Faz 8i, ADR-0061): ortalama yeterli
      // yorumla, dağılım `GET /v1/users/:id/reviews` ile.
      // Satıcı seviyesi bunlardan hesaplanır, saklanmaz (ADR-0129).
      stats: {
        ...stats,
        rating: rating.average,
        reviewCount: rating.count,
        level: sellerLevel({ ...stats, rating: rating.average }, config.sellerLevels),
      },
      // Gizleyen satıcıda null (çevrimdışı ile karıştırılmasın).
      presence,
      // Etkin abonelikli mağaza (ADR-0057); satıcı kartından mağaza sayfasına bağlantı.
      store,
      // Tatildeki satıcının dönüş anı (ADR-0136).
      awayUntil: isAway(user.awayUntil, now) ? user.awayUntil.toISOString() : null,
      // Yalnızca sayı; takip edenler kimseye gösterilmez (ADR-0133).
      followers,
    };
  }

  private async activeStore(
    market: Market,
    userId: string,
    now: Date,
  ): Promise<{ slug: string; name: string } | null> {
    const db = this.databases.db(market);
    const [store, subscribed] = await Promise.all([
      db.store.findUnique({ where: { userId }, select: { slug: true, name: true } }),
      db.storeSubscription.count({
        where: { userId, cancelledAt: null, endsAt: { gt: now } },
      }),
    ]);
    return store && subscribed > 0 ? store : null;
  }

  private async facts(market: Market, userId: string) {
    const row = await this.databases.db(market).user.findUniqueOrThrow({
      where: { id: userId },
      select: TRUST_SELECT,
    });
    return trustFacts(row);
  }

  private async activeUser(auth: AuthUser) {
    const user = await this.databases.db(auth.market).user.findUnique({
      where: { id: auth.userId },
      include: { profile: true },
    });
    if (!user || user.status === 'DELETED') throw unauthorized();
    if (user.status === 'PENDING_DELETION') {
      throw new AppException('profile.errors.deletionPending', HttpStatus.CONFLICT);
    }
    return user;
  }

  private async replaceAvatar(
    auth: AuthUser,
    userId: string,
    key: string | null,
    meta: RequestMeta,
  ): Promise<void> {
    const db = this.databases.db(auth.market);
    const previous = await db.profile.findUnique({
      where: { userId },
      select: { avatarKey: true },
    });
    await db.$transaction(async (tx) => {
      await tx.profile.update({ where: { userId }, data: { avatarKey: key } });
      await this.audit.record(tx, auth.market, {
        action: AUDIT_ACTIONS.avatarChanged,
        actorId: userId,
        targetId: userId,
        meta,
        metadata: { removed: key === null },
      });
    });
    if (previous?.avatarKey && previous.avatarKey !== key) {
      await this.storage.delete(previous.avatarKey);
    }
  }

  avatarUrl(key: string | null | undefined): Promise<string | null> {
    return key ? this.storage.createDownload(key, AVATAR_URL_TTL_SECONDS) : Promise.resolve(null);
  }

  private avatarPrefix(auth: AuthUser): string {
    return `avatars/${auth.market.toLowerCase()}/${auth.userId}/`;
  }

  private invalidAvatar() {
    return new AppException('profile.errors.invalidAvatar', HttpStatus.BAD_REQUEST, {
      values: { megabytes: MAX_AVATAR_MEGABYTES },
    });
  }
}
