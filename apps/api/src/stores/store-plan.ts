import type { StorePlan, StoresConfig } from '@argus/config';

const DAY_MS = 86_400_000;

/** Yapılandırmadaki plan; yoksa (kaldırılmış plan) `undefined`. */
export function findPlan(config: StoresConfig, code: string): StorePlan | undefined {
  return config.plans.find((plan) => plan.code === code);
}

/** Planın verilen dönem fiyatı; dönem satılmıyorsa `undefined`. */
export function periodPrice(plan: StorePlan, months: number): number | undefined {
  return plan.periods.find((period) => period.months === months)?.priceMinor;
}

/**
 * Kök kategoride aktif ilan sınırı. Ücretsiz kotası olmayan kategori sınırsızdır (`null`);
 * etkin planlar ücretsiz kotayı yükseltebilir, düşüremez.
 */
export function quotaLimit(
  config: StoresConfig,
  root: string,
  activePlans: readonly string[],
): number | null {
  const free = config.freeQuotas[root];
  if (free === undefined) return null;
  return activePlans.reduce((limit, code) => {
    const quota = findPlan(config, code)?.quotas[root];
    return quota !== undefined && quota > limit ? quota : limit;
  }, free);
}

/**
 * Takvim ayı ekler (UTC). Hedef ayda gün yoksa ayın son günü: 31 Ocak + 1 ay = 28/29 Şubat.
 */
export function addMonths(date: Date, months: number): Date {
  const result = new Date(date.getTime());
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const last = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
  ).getUTCDate();
  result.setUTCDate(Math.min(day, last));
  return result;
}

/** Abonelik etkin mi (iptal edilmemiş ve bitmemiş). */
export function isActive(
  subscription: { readonly endsAt: Date; readonly cancelledAt: Date | null },
  now: Date,
): boolean {
  return subscription.cancelledAt === null && subscription.endsAt > now;
}

/**
 * Yeni alımın süresi: etkin abonelik varsa bitişinden, yoksa şimdiden başlar (uzatma).
 */
export function extendPeriod(
  current: {
    readonly startsAt: Date;
    readonly endsAt: Date;
    readonly cancelledAt: Date | null;
  } | null,
  months: number,
  now: Date,
): { startsAt: Date; endsAt: Date } {
  if (current && isActive(current, now)) {
    return { startsAt: current.startsAt, endsAt: addMonths(current.endsAt, months) };
  }
  return { startsAt: now, endsAt: addMonths(now, months) };
}

/** Bitişe kalan tam gün (yukarı yuvarlanır; bitmişse 0). */
export function daysLeft(endsAt: Date, now: Date): number {
  return Math.max(0, Math.ceil((endsAt.getTime() - now.getTime()) / DAY_MS));
}

export const addDays = (date: Date, days: number) => new Date(date.getTime() + days * DAY_MS);

/**
 * Mağaza adresi: küçük Latin harf, rakam ve tire; 3–40 karakter, tireyle başlayıp bitmez,
 * art arda tire yok. Ayrılmış kelimeler (sayfa ve rol adları) kullanılamaz.
 */
const SLUG = /^[a-z0-9](?:[a-z0-9]|-(?!-)){1,38}[a-z0-9]$/;
const RESERVED_SLUGS = new Set([
  'admin',
  'api',
  'argus',
  'destek',
  'help',
  'magaza',
  'magazin',
  'moderator',
  'store',
  'support',
  'yardim',
]);

export function isValidSlug(slug: string): boolean {
  return SLUG.test(slug) && !RESERVED_SLUGS.has(slug);
}

/** Çalışan koltuğu: etkin planların en yükseği; plan yoksa 0 (ADR-0058). */
export function seatLimit(config: StoresConfig, activePlans: readonly string[]): number {
  return activePlans.reduce((limit, code) => {
    const seats = findPlan(config, code)?.seats ?? 0;
    return seats > limit ? seats : limit;
  }, 0);
}
