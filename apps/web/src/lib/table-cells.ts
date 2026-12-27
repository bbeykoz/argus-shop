import { formatNumber } from '@argus/i18n/client';
import type { Locale } from '@argus/types';
import type { TableColumn } from './listing-api';
import type { SearchState } from './search-url';

/** Tablo hücresinin metni: sayı yerel biçimde ve katalog birimiyle; eksikse `null` ("–"). */
export function cellText(
  value: string | number | undefined,
  column: TableColumn,
  locale: Locale,
): string | null {
  if (value === undefined || value === '') return null;
  if (typeof value === 'string') return value;
  const number = formatNumber(value, locale);
  return column.unit ? `${number} ${column.unit}` : number;
}

/** Başlığın altındaki tek satıra yazılan alanlar: marka, seri ve model kendi sütununu harcamaz. */
const TITLE_KEYS: ReadonlySet<string> = new Set(['brand', 'series', 'model']);
/** Fiyat ve yerin yanında en çok bu kadar sütun sığar; kalanı başlığın altına iner. */
const MAX_COLUMNS = 5;

/**
 * Sütunların tablodaki yeri (görsel 1). Hepsi ayrı sütun olunca fotoğraf eziliyor, fiyat ve yer
 * tablonun dışında kalıyordu.
 */
export function splitColumns(columns: readonly TableColumn[]): {
  readonly inTitle: readonly TableColumn[];
  readonly cells: readonly TableColumn[];
} {
  const own = columns.filter((column) => !TITLE_KEYS.has(column.key));
  return {
    inTitle: [...columns.filter((column) => TITLE_KEYS.has(column.key)), ...own.slice(MAX_COLUMNS)],
    cells: own.slice(0, MAX_COLUMNS),
  };
}

/** Tablonun sütunları: tek değeri seçili alanın (ör. marka) sütunu düşer, her satırda aynı yazar. */
export function visibleColumns(
  columns: readonly TableColumn[],
  attributes: SearchState['attributes'],
): readonly TableColumn[] {
  return columns.filter((column) => attributes[column.key]?.values?.length !== 1);
}
