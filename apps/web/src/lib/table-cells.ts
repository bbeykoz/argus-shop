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

/** Tablonun sütunları: tek değeri seçili alanın (ör. marka) sütunu düşer, her satırda aynı yazar. */
export function visibleColumns(
  columns: readonly TableColumn[],
  attributes: SearchState['attributes'],
): readonly TableColumn[] {
  return columns.filter((column) => attributes[column.key]?.values?.length !== 1);
}
