import type { LoanConfig, LoanProduct } from './schema.js';

/**
 * Kredi hesaplama (rakip 1, ADR-0118). Yalnızca bilgi verir: Argus kredi vermez, aracılık etmez.
 * Örnek oran, vergi, kredi/değer oranı ve vade sınırı market ayarındadır (`loan`).
 */
export type LoanKind = 'vehicle' | 'property';

/** İlanın kategori yoluna (kökten yaprağa anahtarlar) uyan kredi türü; yoksa null. */
export function loanKind(config: LoanConfig, categoryKeys: readonly string[]): LoanKind | null {
  if (!config.enabled) return null;
  const fits = (kind: LoanKind) =>
    categoryKeys.some((key) => config[kind].categories.includes(key));
  if (fits('vehicle')) return 'vehicle';
  return fits('property') ? 'property' : null;
}

export interface LoanLimits {
  /** Çekilebilecek en çok kredi (alt birim) ve en uzun vade (ay). */
  readonly maxMinor: number;
  readonly maxMonths: number;
}

/** Fiyatın düştüğü kademe; kredi verilmeyen fiyatta null. */
export function loanLimits(product: LoanProduct, priceMinor: number): LoanLimits | null {
  const tier = product.tiers.find((t) => t.upToMinor === null || priceMinor <= t.upToMinor);
  if (!tier || tier.maxShareBps === 0 || priceMinor <= 0) return null;
  return {
    maxMinor: Math.floor((priceMinor * tier.maxShareBps) / 10_000),
    maxMonths: tier.maxMonths,
  };
}

/** Seçilebilen vadeler: ayardaki listeden kademenin izin verdikleri. */
export const loanTerms = (product: LoanProduct, maxMonths: number): number[] =>
  product.termMonths.filter((months) => months <= maxMonths);

export interface LoanInput {
  readonly principalMinor: number;
  /** Oran baz puan; `rateUnit` aylık ya da yıllık olduğunu söyler. */
  readonly rateBps: number;
  readonly rateUnit: LoanConfig['rateUnit'];
  /** Faizin üstüne eklenen vergi ve fonların toplamı (baz puan). */
  readonly taxBps: number;
  readonly months: number;
}

export interface LoanPlan {
  readonly monthlyMinor: number;
  readonly totalMinor: number;
  /** Faiz ve vergi toplamı. */
  readonly costMinor: number;
}

/** Eşit taksitli kredi. Taksit en yakın alt birime yuvarlanır; toplam taksitlerin toplamıdır. */
export function loanPlan(input: LoanInput): LoanPlan {
  const { principalMinor, months } = input;
  const yearly = input.rateUnit === 'YEARLY';
  const rate = ((input.rateBps / 10_000) * (1 + input.taxBps / 10_000)) / (yearly ? 12 : 1);
  const exact =
    rate === 0 ? principalMinor / months : (principalMinor * rate) / (1 - (1 + rate) ** -months);
  const monthlyMinor = Math.round(exact);
  const totalMinor = monthlyMinor * months;
  return { monthlyMinor, totalMinor, costMinor: Math.max(0, totalMinor - principalMinor) };
}
