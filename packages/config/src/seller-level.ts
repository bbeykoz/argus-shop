import type { SellerLevelRule } from './schema.js';

export type SellerLevel = SellerLevelRule['level'];

/** Seviyenin dayandığı, kayıtlardan okunan gerçekler. */
export interface SellerRecord {
  /** Tamamlanmış bütün satışlar. */
  readonly totalSales: number;
  /** Başarılı teslim oranı (0–1); yeterli sipariş yoksa null. */
  readonly successRate: number | null;
  /** Ortalama puan; yeterli yorum yoksa null. */
  readonly rating: number | null;
}

/** Bilinmeyen oran ya da puan engel değildir: az veriyle satıcı cezalandırılmaz. */
const enough = (value: number | null, min: number) => value === null || value >= min;

const reached = (record: SellerRecord, rule: SellerLevelRule) =>
  record.totalSales >= rule.minSales &&
  enough(record.successRate, rule.minSuccessRate) &&
  enough(record.rating, rule.minRating);

/**
 * Satıcı seviyesi: koşullarının hepsi sağlanan en yüksek basamak. Saklanmaz; oran ya da puan
 * düşünce seviye de düşer.
 */
export function sellerLevel(
  record: SellerRecord,
  rules: readonly SellerLevelRule[],
): SellerLevel | null {
  return rules.findLast((rule) => reached(record, rule))?.level ?? null;
}

export interface NextSellerLevel {
  readonly level: SellerLevel;
  readonly minSales: number;
  readonly missingSales: number;
  /** Satış sayısı yetse de seviyeyi tutan eksik oran; yoksa null. */
  readonly successRate: number | null;
  /** Satış sayısı yetse de seviyeyi tutan eksik puan; yoksa null. */
  readonly rating: number | null;
}

/** Bulunulan seviyenin bir üstü ve ona kalanlar; en üstteyse null. */
export function nextSellerLevel(
  record: SellerRecord,
  rules: readonly SellerLevelRule[],
): NextSellerLevel | null {
  const current = sellerLevel(record, rules);
  const next = rules[rules.findIndex((rule) => rule.level === current) + 1];
  if (!next) return null;
  return {
    level: next.level,
    minSales: next.minSales,
    missingSales: Math.max(0, next.minSales - record.totalSales),
    successRate: enough(record.successRate, next.minSuccessRate) ? null : next.minSuccessRate,
    rating: enough(record.rating, next.minRating) ? null : next.minRating,
  };
}
