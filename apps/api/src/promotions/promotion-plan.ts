import { PROMOTION_KINDS, type PromotionKind, type PromotionsConfig } from '@argus/config';

const DAY_MS = 86_400_000;

/** Satın alma kalemi: ürün, süre ve o anki fiyat (KDV dahil alt birim). */
export interface PromotionItem {
  readonly kind: PromotionKind;
  readonly days: number;
  readonly priceMinor: number;
}

/** Kalemin ilandaki zamanı: üst üste alımda önceki bitişten başlar. */
export interface ScheduledItem extends PromotionItem {
  readonly startsAt: Date;
  readonly endsAt: Date;
}

export type PlanError = 'promotionUnavailable' | 'promotionDuplicate' | 'promotionTooLong';

export class PromotionPlanError extends Error {
  constructor(readonly code: PlanError) {
    super(code);
    this.name = 'PromotionPlanError';
  }
}

export const isPromotionKind = (value: unknown): value is PromotionKind =>
  typeof value === 'string' && (PROMOTION_KINDS as readonly string[]).includes(value);

/**
 * İstenen ürün ve sürelerin fiyatı (yapılandırmadan; istemcinin tutarına güvenilmez). Markette
 * satılmayan ürün veya süre, aynı ürünün iki kez istenmesi hata.
 */
export function priceItems(
  config: PromotionsConfig,
  requested: readonly { readonly kind: PromotionKind; readonly days: number }[],
): PromotionItem[] {
  const seen = new Set<PromotionKind>();
  return requested.map(({ kind, days }) => {
    if (seen.has(kind)) throw new PromotionPlanError('promotionDuplicate');
    seen.add(kind);
    const option = config.products[kind]?.find((o) => o.days === days);
    if (!option) throw new PromotionPlanError('promotionUnavailable');
    return { kind, days, priceMinor: option.priceMinor };
  });
}

export const totalOf = (items: readonly PromotionItem[]): number =>
  items.reduce((sum, item) => sum + item.priceMinor, 0);

/**
 * Kalemleri zamana yerleştirir. Aynı ürün ilanda sürüyorsa yeni süre onun bitişinden başlar
 * (uzatma); değilse hemen. `maxDaysAhead` verilirse bitiş bugünden en çok o kadar gün ileride
 * olabilir (ödeme başlamadan denetim; ödenmiş alım bu sınırla reddedilmez).
 */
export function scheduleItems(
  items: readonly PromotionItem[],
  latestEnds: ReadonlyMap<PromotionKind, Date>,
  now: Date,
  maxDaysAhead?: number,
): ScheduledItem[] {
  return items.map((item) => {
    const previous = latestEnds.get(item.kind);
    const startsAt = previous && previous > now ? previous : now;
    const endsAt = new Date(startsAt.getTime() + item.days * DAY_MS);
    if (maxDaysAhead !== undefined && endsAt.getTime() - now.getTime() > maxDaysAhead * DAY_MS) {
      throw new PromotionPlanError('promotionTooLong');
    }
    return { ...item, startsAt, endsAt };
  });
}

/** Ürün başına en geç bitiş (yalnızca bitmemişler). */
export function latestEnds(
  rows: readonly { readonly kind: PromotionKind; readonly endsAt: Date }[],
  now: Date,
): Map<PromotionKind, Date> {
  const result = new Map<PromotionKind, Date>();
  for (const row of rows) {
    if (row.endsAt <= now) continue;
    const current = result.get(row.kind);
    if (!current || row.endsAt > current) result.set(row.kind, row.endsAt);
  }
  return result;
}

/** Kartta görünen dopingler. */
export interface CardHighlights {
  readonly urgent: boolean;
  readonly bold: boolean;
  readonly frame: boolean;
}

export const NO_HIGHLIGHTS: CardHighlights = { urgent: false, bold: false, frame: false };

/** Bitiş tarihlerinden kart görünümü (bitiş "şimdi"den sonraysa etkin). */
export function highlightsAt(
  until: {
    readonly urgent: Date | string | null;
    readonly bold: Date | string | null;
    readonly frame: Date | string | null;
  },
  now: Date,
): CardHighlights {
  const active = (value: Date | string | null) =>
    value !== null && new Date(value).getTime() > now.getTime();
  return { urgent: active(until.urgent), bold: active(until.bold), frame: active(until.frame) };
}

/**
 * Rastgele sıranın tohumu: `rotationMinutes` boyunca aynı (önbellek ve sayfa yenilemede
 * kararlı), sonra değişir. Bütün öne çıkan ilanlar sırayla görünür.
 */
export const rotationSeed = (now: Date, rotationMinutes: number): number =>
  Math.floor(now.getTime() / (rotationMinutes * 60_000));
