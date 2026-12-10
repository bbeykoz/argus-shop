import type { FraudConfig, RiskSignal } from '@argus/config';

/** Skora giren bir sinyal; `value` görevliye bağlam verir (ör. hesap sayısı, düşüş yüzdesi). */
export interface SignalHit {
  readonly code: RiskSignal;
  readonly weight: number;
  readonly value?: number;
}

export interface RiskResult {
  readonly score: number;
  readonly signals: readonly SignalHit[];
  /** Skor eşiği aştı: sipariş kazancı bekler, ilan incelemeye düşer. */
  readonly review: boolean;
}

/** İşlemi yapan tarafın oturum geçmişinden çıkan bilgiler. */
export interface ActorFacts {
  readonly accountAgeDays: number;
  /** Aynı IP özetiyle oturum açmış başka hesap sayısı (geriye bakma süresinde). */
  readonly sharedIpAccounts: number;
  /** Aynı cihaz özetiyle oturum açmış başka hesap sayısı. */
  readonly sharedDeviceAccounts: number;
  /** İstek IP'si VPN, vekil veya Tor. */
  readonly anonymousIp: boolean;
  /** Mesajlarda platform dışı ödeme ihlali sayısı (geriye bakma süresinde). */
  readonly offPlatformStrikes: number;
}

export interface OrderFacts {
  readonly amountMinor: bigint;
  readonly buyer: ActorFacts;
  readonly sellerAccountAgeDays: number;
  readonly sellerOffPlatformStrikes: number;
  /** Alıcının IP'si veya cihazı satıcının oturumlarında da görüldü. */
  readonly sameParty: boolean;
  /** Pencere içindeki en büyük fiyat düşüşü (baz puan); düşüş yoksa 0. */
  readonly priceDropBps: number;
  /** İlanda kopya fotoğraf işareti var (moderatörün reddetmediği). */
  readonly duplicatePhoto: boolean;
  /** Alıcının pencere içinde açtığı sipariş sayısı (bu sipariş dahil). */
  readonly recentOrders: number;
}

export interface ListingFacts {
  readonly priceMinor: bigint | null;
  readonly seller: ActorFacts;
  /** Satıcının pencere içinde yayına gönderdiği ilan sayısı (bu ilan dahil). */
  readonly recentListings: number;
}

/** Ağırlıkları toplar (en fazla 100); ağırlığı 0 olan sinyal kayda girmez. */
function result(config: FraudConfig, hits: ReadonlyArray<SignalHit | null>): RiskResult {
  const signals = hits.filter((h): h is SignalHit => h !== null && h.weight > 0);
  const score = Math.min(
    100,
    signals.reduce((sum, h) => sum + h.weight, 0),
  );
  return { score, signals, review: score >= config.reviewScore };
}

const hit = (
  config: FraudConfig,
  code: RiskSignal,
  when: boolean,
  value?: number,
): SignalHit | null =>
  when ? { code, weight: config.weights[code], ...(value === undefined ? {} : { value }) } : null;

/** Ortak sinyaller: paylaşılan IP/cihaz, anonim IP, platform dışı ödeme ihlali. */
function actorHits(config: FraudConfig, actor: ActorFacts): Array<SignalHit | null> {
  return [
    hit(
      config,
      'SHARED_IP',
      actor.sharedIpAccounts >= config.sharedIpAccounts,
      actor.sharedIpAccounts,
    ),
    hit(
      config,
      'SHARED_DEVICE',
      actor.sharedDeviceAccounts >= config.sharedDeviceAccounts,
      actor.sharedDeviceAccounts,
    ),
    hit(config, 'ANONYMOUS_IP', actor.anonymousIp),
  ];
}

/** Sipariş skoru: alıcının ve satıcının sinyalleri, ilanın geçmişi. */
export function scoreOrder(config: FraudConfig, facts: OrderFacts): RiskResult {
  const high = facts.amountMinor >= BigInt(config.highAmountMinor);
  const strikes = facts.buyer.offPlatformStrikes + facts.sellerOffPlatformStrikes;
  return result(config, [
    hit(
      config,
      'NEW_BUYER_HIGH_AMOUNT',
      high && facts.buyer.accountAgeDays < config.newAccountDays,
      facts.buyer.accountAgeDays,
    ),
    hit(
      config,
      'NEW_SELLER_HIGH_AMOUNT',
      high && facts.sellerAccountAgeDays < config.newAccountDays,
      facts.sellerAccountAgeDays,
    ),
    ...actorHits(config, facts.buyer),
    hit(config, 'SAME_PARTY', facts.sameParty),
    hit(
      config,
      'PRICE_DROP',
      facts.priceDropBps >= config.priceDropBps,
      Math.round(facts.priceDropBps / 100),
    ),
    hit(config, 'DUPLICATE_PHOTO', facts.duplicatePhoto),
    hit(config, 'ORDER_VELOCITY', facts.recentOrders >= config.velocity.orders, facts.recentOrders),
    hit(config, 'OFF_PLATFORM', strikes > 0, strikes),
  ]);
}

/** İlan yayını skoru: satıcının sinyalleri ve yayın hızı. */
export function scoreListing(config: FraudConfig, facts: ListingFacts): RiskResult {
  const high = facts.priceMinor !== null && facts.priceMinor >= BigInt(config.highAmountMinor);
  return result(config, [
    hit(
      config,
      'NEW_SELLER_HIGH_AMOUNT',
      high && facts.seller.accountAgeDays < config.newAccountDays,
      facts.seller.accountAgeDays,
    ),
    ...actorHits(config, facts.seller),
    hit(
      config,
      'LISTING_VELOCITY',
      facts.recentListings >= config.velocity.listings,
      facts.recentListings,
    ),
    hit(
      config,
      'OFF_PLATFORM',
      facts.seller.offPlatformStrikes > 0,
      facts.seller.offPlatformStrikes,
    ),
  ]);
}

/**
 * Pencere içindeki en büyük fiyat düşüşü (baz puan): pencerede görülen en yüksek fiyattan
 * güncel fiyata. Pencere başındaki fiyat ilk değişikliğin eski fiyatıdır.
 */
export function priceDropBps(
  current: bigint,
  changes: ReadonlyArray<{ oldPriceMinor: bigint; newPriceMinor: bigint }>,
): number {
  let peak = current;
  for (const c of changes) {
    if (c.oldPriceMinor > peak) peak = c.oldPriceMinor;
    if (c.newPriceMinor > peak) peak = c.newPriceMinor;
  }
  if (peak <= current || peak === 0n) return 0;
  return Number(((peak - current) * 10_000n) / peak);
}
