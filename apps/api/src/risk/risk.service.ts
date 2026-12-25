import { getMarketConfig, type FraudConfig } from '@argus/config';
import type { Market } from '@argus/types';
import { Injectable, Logger } from '@nestjs/common';
import type { RequestMeta } from '../common/request-meta.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { IpReputationProvider } from './ip-reputation.provider.js';
import {
  priceDropBps,
  scoreListing,
  scoreOrder,
  type ActorFacts,
  type RiskResult,
} from './risk-signals.js';

type Tx = Prisma.TransactionClient;

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;
/** Paylaşılan IP/cihaz sayımında üst sınır (eşikler bundan küçük). */
const SHARED_CAP = 100;

export interface OrderRiskInput {
  readonly buyerId: string;
  readonly sellerId: string;
  readonly listingId: string;
  /** Alıcının ödeyeceği toplam (alt birim); sepette sepetin toplamı. */
  readonly amountMinor: bigint;
  /** Aynı anda açılan sipariş sayısı (sepet, ADR-0100). */
  readonly orders?: number;
}

export interface ListingRiskInput {
  readonly id: string;
  readonly sellerId: string;
  readonly priceMinor: bigint | null;
}

/**
 * Dolandırıcılık skoru (Faz 7d, ADR-0047). Sinyaller işlemi yapanın oturum geçmişinden
 * (özetlenmiş IP ve cihaz), hesap yaşından, mesajlaşma ihlallerinden ve ilanın geçmişinden
 * çıkarılır; ağırlıklar ve eşikler market ayarında. Skor yalnızca personele görünür.
 */
@Injectable()
export class RiskService {
  private readonly logger = new Logger(RiskService.name);

  constructor(
    private readonly databases: DatabaseRouter,
    private readonly pii: PiiCrypto,
    private readonly ipReputation: IpReputationProvider,
  ) {}

  /** Sipariş açılırken (alıcının isteğiyle) skor. Kayıt `record` ile siparişle aynı işlemde. */
  async assessOrder(
    market: Market,
    input: OrderRiskInput,
    meta: RequestMeta,
    now = new Date(),
  ): Promise<RiskResult> {
    const config = getMarketConfig(market).fraud;
    const db = this.databases.db(market);
    const buyer = await this.actor(market, config, input.buyerId, meta, now);
    const since = new Date(now.getTime() - config.lookbackDays * DAY_MS);
    const seller = await db.user.findUniqueOrThrow({
      where: { id: input.sellerId },
      select: { createdAt: true },
    });
    const hashes = this.hashes(market, meta);
    const shared = [
      ...(hashes.ip ? [{ ipHash: hashes.ip }] : []),
      ...(hashes.device ? [{ deviceHash: hashes.device }] : []),
    ];
    const sameParty =
      shared.length > 0 &&
      (await db.session.count({
        where: { userId: input.sellerId, lastUsedAt: { gte: since }, OR: shared },
      })) > 0;
    const listing = await db.listing.findUniqueOrThrow({
      where: { id: input.listingId },
      select: { priceMinor: true },
    });
    const changes = await db.listingPriceChange.findMany({
      where: {
        listingId: input.listingId,
        createdAt: { gte: new Date(now.getTime() - config.priceDropHours * HOUR_MS) },
      },
      select: { oldPriceMinor: true, newPriceMinor: true },
    });
    const duplicatePhoto =
      (await db.listingFlag.count({
        where: {
          listingId: input.listingId,
          source: 'DUPLICATE_PHOTO',
          OR: [{ resolution: null }, { resolution: 'REJECTED' }],
        },
      })) > 0;
    const recentOrders = await db.order.count({
      where: {
        buyerId: input.buyerId,
        createdAt: { gte: new Date(now.getTime() - config.velocity.windowMinutes * MINUTE_MS) },
      },
    });
    return scoreOrder(config, {
      amountMinor: input.amountMinor,
      buyer,
      sellerAccountAgeDays: ageDays(seller.createdAt, now),
      sellerOffPlatformStrikes: await this.strikes(market, input.sellerId, since),
      sameParty,
      priceDropBps: listing.priceMinor === null ? 0 : priceDropBps(listing.priceMinor, changes),
      duplicatePhoto,
      recentOrders: recentOrders + (input.orders ?? 1),
    });
  }

  /** İlan yayına gönderilirken (satıcının isteğiyle) skor ve kayıt. */
  async assessListing(
    market: Market,
    listing: ListingRiskInput,
    meta: RequestMeta,
    now = new Date(),
  ): Promise<RiskResult> {
    const config = getMarketConfig(market).fraud;
    const seller = await this.actor(market, config, listing.sellerId, meta, now);
    const recentListings = await this.databases.db(market).listingEvent.count({
      where: {
        actorId: listing.sellerId,
        fromStatus: { in: ['DRAFT', 'REJECTED'] },
        toStatus: { in: ['ACTIVE', 'PENDING_REVIEW'] },
        listingId: { not: listing.id },
        createdAt: { gte: new Date(now.getTime() - config.velocity.windowMinutes * MINUTE_MS) },
      },
    });
    return scoreListing(config, {
      priceMinor: listing.priceMinor,
      seller,
      recentListings: recentListings + 1,
    });
  }

  /** Hesabı kaydeder (değiştirilmez); siparişte sipariş işlemiyle birlikte. */
  async record(
    tx: Tx,
    subject: { readonly orderId: string } | { readonly listingId: string },
    userId: string,
    risk: RiskResult,
  ): Promise<void> {
    await tx.riskAssessment.create({
      data: {
        subject: 'orderId' in subject ? 'ORDER' : 'LISTING',
        ...subject,
        userId,
        score: risk.score,
        signals: risk.signals as unknown as Prisma.InputJsonValue,
        review: risk.review,
      },
    });
  }

  /** İşlemi yapanın sinyalleri: hesap yaşı, paylaşılan IP/cihaz, anonim IP, ihlaller. */
  private async actor(
    market: Market,
    config: FraudConfig,
    userId: string,
    meta: RequestMeta,
    now: Date,
  ): Promise<ActorFacts> {
    const db = this.databases.db(market);
    const since = new Date(now.getTime() - config.lookbackDays * DAY_MS);
    const user = await db.user.findUniqueOrThrow({
      where: { id: userId },
      select: { createdAt: true },
    });
    const hashes = this.hashes(market, meta);
    const others = async (where: Prisma.SessionWhereInput) =>
      (
        await db.session.findMany({
          where: { ...where, userId: { not: userId }, lastUsedAt: { gte: since } },
          select: { userId: true },
          distinct: ['userId'],
          take: SHARED_CAP,
        })
      ).length;
    return {
      accountAgeDays: ageDays(user.createdAt, now),
      sharedIpAccounts: hashes.ip ? await others({ ipHash: hashes.ip }) : 0,
      sharedDeviceAccounts: hashes.device ? await others({ deviceHash: hashes.device }) : 0,
      anonymousIp: hashes.ip ? await this.anonymous(meta.ip) : false,
      offPlatformStrikes: await this.strikes(market, userId, since),
    };
  }

  /** Yerel ağ ve geri döngü adresi (vekil arkası, geliştirme) IP sinyali vermez. */
  private hashes(market: Market, meta: RequestMeta) {
    return {
      ip: publicIp(meta.ip) ? this.pii.hash(market, 'ip', meta.ip) : null,
      device: meta.deviceId ? this.pii.hash(market, 'device', meta.deviceId) : null,
    };
  }

  private strikes(market: Market, userId: string, since: Date): Promise<number> {
    return this.databases
      .db(market)
      .messagingStrike.count({ where: { userId, createdAt: { gte: since } } });
  }

  /** Sağlayıcı hatası işlemi durdurmaz: sinyal yok sayılır. */
  private async anonymous(ip: string): Promise<boolean> {
    try {
      return await this.ipReputation.anonymous(ip);
    } catch (error) {
      this.logger.warn(`IP itibarı sorgulanamadı: ${String(error)}`);
      return false;
    }
  }
}

/**
 * Herkese açık IP mi: geri döngü, özel ağ (RFC 1918, CGNAT, ULA), bağlantı yerel ve bilinmeyen
 * adresler paylaşılan IP ve anonim IP sinyallerine girmez (aynı ağdaki herkes eşleşirdi).
 */
export function publicIp(raw: string): boolean {
  const ip = raw.toLowerCase().startsWith('::ffff:') ? raw.slice(7) : raw.toLowerCase();
  const v4 = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(ip);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return !(
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    );
  }
  if (!ip.includes(':')) return false;
  return !(ip === '::1' || ip === '::' || /^f[cd]/.test(ip) || /^fe[89ab]/.test(ip));
}

const ageDays = (createdAt: Date, now: Date) =>
  Math.max(0, Math.floor((now.getTime() - createdAt.getTime()) / DAY_MS));
