import type { MoneyView, TableColumn } from './listing-api';

/**
 * Karşılaştırma (giydirme b1): en fazla üç ilan yan yana. Tamamen istemcide; seçilen ilanın
 * kart özeti tarayıcıda (`localStorage`, market başına ayrı anahtar) durur.
 */
export const COMPARE_MAX = 3;

export interface CompareItem {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly price: MoneyView | null;
  readonly cover: string | null;
  readonly place: readonly string[];
  readonly summary: Readonly<Record<string, string | number>>;
  /** Eklendiği sayfanın sütunları (farklı kategorilerden ilanlar birleşik tabloda). */
  readonly columns: readonly TableColumn[];
}

/** Biçim değişince sürüm artar: eski kayıtlar okunmaz, tepsi boş başlar. */
export const compareStorageKey = (market: string) => `argus_compare_v1_${market}`;

type Loose = Record<string, unknown>;
const isObject = (value: unknown): value is Loose => typeof value === 'object' && value !== null;
const isPrice = (value: unknown) =>
  value === null ||
  (isObject(value) && Number.isInteger(value.amountMinor) && typeof value.currency === 'string');
const isColumn = (value: unknown) =>
  isObject(value) &&
  typeof value.key === 'string' &&
  typeof value.name === 'string' &&
  (value.unit === null || typeof value.unit === 'string') &&
  (value.better === null || value.better === 'lower' || value.better === 'higher');

/** Depodaki kayıt tam biçimde mi: bozuk alan çizimde hata verir (fiyat biçimi, React çocuğu). */
const isItem = (value: unknown): value is CompareItem =>
  isObject(value) &&
  typeof value.id === 'string' &&
  typeof value.slug === 'string' &&
  typeof value.title === 'string' &&
  isPrice(value.price) &&
  // Görsel adresi yalnızca http(s); depoya elle yazılmış başka şema çizilmez.
  (value.cover === null || (typeof value.cover === 'string' && /^https?:\/\//.test(value.cover))) &&
  Array.isArray(value.place) &&
  value.place.every((p) => typeof p === 'string') &&
  Array.isArray(value.columns) &&
  value.columns.every(isColumn) &&
  isObject(value.summary) &&
  Object.values(value.summary).every((v) => typeof v === 'string' || typeof v === 'number');

/** Saklanan liste; bozuk veya beklenmeyen veri boş liste. */
export function readCompare(raw: string | null): CompareItem[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isItem).slice(0, COMPARE_MAX) : [];
  } catch {
    return [];
  }
}

/** Listede varsa çıkarır, yoksa ekler; liste doluysa aynı listeyi döndürür. */
export function toggleCompare(
  items: readonly CompareItem[],
  item: CompareItem,
): readonly CompareItem[] {
  if (items.some((i) => i.id === item.id)) return items.filter((i) => i.id !== item.id);
  if (items.length >= COMPARE_MAX) return items;
  return [...items, item];
}

/** İlanların sütunları, ilk görünüş sırasıyla ve tekrarsız. */
export function compareColumns(items: readonly CompareItem[]): TableColumn[] {
  const seen = new Map<string, TableColumn>();
  for (const item of items) {
    for (const column of item.columns) if (!seen.has(column.key)) seen.set(column.key, column);
  }
  return [...seen.values()];
}

/** Tek kazanan: en az iki değer ve en iyi değerde eşitlik yoksa. */
function winner(
  values: readonly { readonly id: string; readonly value: number }[],
  better: 'lower' | 'higher',
): string | null {
  if (values.length < 2) return null;
  const sign = better === 'lower' ? 1 : -1;
  const sorted = [...values].sort((a, b) => sign * (a.value - b.value));
  return sorted[0]!.value === sorted[1]!.value ? null : sorted[0]!.id;
}

/**
 * En iyi hücreler: sütun anahtarı (fiyat için `price`) → kazanan ilanın kimliği. Yönü olmayan
 * sütun karşılaştırılmaz; fiyat her zaman düşük olan, yalnızca aynı para birimindeyse.
 */
export function bestCells(
  items: readonly CompareItem[],
  columns: readonly TableColumn[],
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const column of columns) {
    if (!column.better) continue;
    const values = items.flatMap((item) => {
      const value = item.summary[column.key];
      return typeof value === 'number' ? [{ id: item.id, value }] : [];
    });
    const id = winner(values, column.better);
    if (id) result[column.key] = id;
  }
  const priced = items.filter((item) => item.price !== null);
  if (new Set(priced.map((item) => item.price!.currency)).size === 1) {
    const id = winner(
      priced.map((item) => ({ id: item.id, value: item.price!.amountMinor })),
      'lower',
    );
    if (id) result.price = id;
  }
  return result;
}
