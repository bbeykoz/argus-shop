import { formatNumber } from '@argus/i18n/client';
import type { Locale } from '@argus/types';
import type { TableColumn } from './listing-api';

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
