import type { Currency } from '@argus/types';

/** Ücret kuralı (API `feeRuleSchema`): oranlar baz puan, tutarlar alt birim. */
export interface FeeRule {
  readonly sellerCommissionBps: number;
  readonly sellerCommissionMinMinor: number;
  /** `null`: üst sınır yok. */
  readonly sellerCommissionMaxMinor: number | null;
  readonly buyerServiceFeeBps: number;
  readonly buyerServiceFeeFixedMinor: number;
}

export interface FeeTable {
  readonly fees: FeeRule;
  readonly categoryFees: Readonly<Record<string, Partial<FeeRule>>>;
  readonly mediatedCategoryFees: Readonly<Record<string, Partial<FeeRule>>>;
}

export interface FeeOverrideView {
  readonly categoryKey: string | null;
  readonly mediated: boolean;
  readonly rule: Partial<FeeRule>;
  readonly updatedAt: string;
  readonly updatedBy: string;
}

export interface FeeHistoryEntry {
  readonly action: 'fees.override_saved' | 'fees.override_deleted';
  readonly actorId: string | null;
  readonly metadata: {
    readonly categoryKey: string | null;
    readonly mediated: boolean;
    readonly before: Partial<FeeRule> | null;
    readonly after: Partial<FeeRule> | null;
  };
  readonly createdAt: string;
}

/** `GET /v1/admin/:market/fees` (ADMIN, ADR-0042). */
export interface FeesAdminView {
  readonly currency: Currency;
  /** Yapılandırma dosyasındaki varsayılanlar. */
  readonly config: FeeTable;
  /** Panel istisnalarıyla geçerli tablo. */
  readonly effective: FeeTable;
  readonly overrides: readonly FeeOverrideView[];
  readonly history: readonly FeeHistoryEntry[];
}

export const FEE_FIELDS = [
  'sellerCommissionBps',
  'sellerCommissionMinMinor',
  'sellerCommissionMaxMinor',
  'buyerServiceFeeBps',
  'buyerServiceFeeFixedMinor',
] as const;
export type FeeField = (typeof FEE_FIELDS)[number];

const isRate = (field: FeeField) => field.endsWith('Bps');

/** Form alanı adı = API alan yolu: API'nin alan hataları doğrudan alana düşer. */
export const fieldName = (field: FeeField) => `rule.${field}`;
export const NO_MAX = 'rule.noMax';

/** Satırdaki istisnanın kimliği (genel kural için boş anahtar). */
export const overrideKey = (o: { categoryKey: string | null; mediated: boolean }) =>
  `${o.categoryKey ?? ''}:${o.mediated ? 'm' : 'd'}`;

const DECIMAL = /^\d+(?:[.,]\d{1,2})?$/;

/** "5", "5,5", "12.25" → yüzde yüz katı (baz puan / alt birim); geçersizse undefined. */
export function hundredths(raw: string): number | undefined {
  const text = raw.trim().replace(/\s/g, '');
  if (!DECIMAL.test(text)) return undefined;
  return Math.round(Number(text.replace(',', '.')) * 100);
}

export type FeeFormResult =
  | { readonly ok: true; readonly rule: Partial<FeeRule> }
  | { readonly ok: false; readonly fields: Readonly<Record<string, 'invalid_format' | 'too_big'>> };

/**
 * Panel formu: oranlar yüzde (ör. 5,5), tutarlar ana birim (ör. 15,00). Boş alan
 * yapılandırmadan gelir (gönderilmez). "Üst sınır yok" işaretliyse üst sınır `null`.
 */
export function parseFeeForm(form: FormData): FeeFormResult {
  const rule: Record<string, number | null> = {};
  const fields: Record<string, 'invalid_format' | 'too_big'> = {};
  for (const field of FEE_FIELDS) {
    const raw = String(form.get(fieldName(field)) ?? '');
    if (field === 'sellerCommissionMaxMinor' && form.get(NO_MAX) === 'on') {
      rule[field] = null;
      continue;
    }
    if (raw.trim() === '') continue;
    const value = hundredths(raw);
    if (value === undefined) fields[fieldName(field)] = 'invalid_format';
    else if (isRate(field) && value > 10_000) fields[fieldName(field)] = 'too_big';
    else rule[field] = value;
  }
  return Object.keys(fields).length > 0
    ? { ok: false, fields }
    : { ok: true, rule: rule as Partial<FeeRule> };
}

/** Formun ön değeri: baz puan / alt birim → "5.5" (ondalık ayırıcıyı form her iki biçimde alır). */
export function formValue(rule: Partial<FeeRule>, field: FeeField): string {
  const value = rule[field];
  return value === undefined || value === null ? '' : String(value / 100);
}

/** Kategori satırları: yapılandırmadaki ve paneldeki istisna anahtarları, sıralı. */
export function categoryRows(view: FeesAdminView) {
  const keys = new Set<string>();
  for (const table of [view.config, view.effective]) {
    for (const key of Object.keys(table.categoryFees)) keys.add(`${key}:d`);
    for (const key of Object.keys(table.mediatedCategoryFees)) keys.add(`${key}:m`);
  }
  const panel = new Map(view.overrides.map((o) => [overrideKey(o), o]));
  return [...keys].sort().map((id) => {
    const [categoryKey = '', mode] = id.split(':');
    const mediated = mode === 'm';
    const table = (t: FeeTable) => (mediated ? t.mediatedCategoryFees : t.categoryFees);
    return {
      categoryKey,
      mediated,
      config: table(view.config)[categoryKey] ?? null,
      effective: table(view.effective)[categoryKey] ?? {},
      override: panel.get(id) ?? null,
    };
  });
}
