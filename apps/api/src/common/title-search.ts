import { matchesWords } from '@argus/i18n';
import { z } from 'zod';

/** Başlıkla aranan kendi kayıtlarında (ilan, sipariş) bakılan en yeni kayıt sayısı. */
export const TITLE_SCAN = 5000;

/** Hesap listelerindeki arama metni: kırpılır, boşsa yoktur. */
export const SEARCH_TEXT_MAX = 100;
export function searchText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  return value.trim().slice(0, SEARCH_TEXT_MAX) || undefined;
}

/** Adresteki `q`. `optional` şart: zod, hiç gönderilmeyen zorunlu alanı dönüştürmeden reddeder. */
export const searchTextSchema = z.unknown().optional().transform(searchText);

/** İmleçten sonraki kimlikler; imleç artık listede değilse baştan. */
export function idsAfter(
  ids: readonly string[],
  cursor: string | undefined,
  take: number,
): string[] {
  const from = cursor ? ids.indexOf(cursor) + 1 : 0;
  return ids.slice(from, from + take);
}

/** Kimlik sırasına dizer; veritabanı `in` sorgusu sıra vermez. */
export function inIdOrder<Row extends { readonly id: string }>(
  rows: readonly Row[],
  ids: readonly string[],
): Row[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

/**
 * Başlıkta arama (ADR-0146): kişinin kendi kayıtları az olduğundan bellekte, sitedeki aramayla aynı
 * katlamayla (büyük harf, aksan ve Latin/Kiril farkı yok) bakılır.
 */
export function matchingIds(
  rows: readonly { readonly id: string; readonly title: string; readonly number?: unknown }[],
  query: string,
): string[] {
  const exact = query.trim();
  return rows
    .filter((row) => matchesWords(row.title, query) || String(row.number ?? '') === exact)
    .map((row) => row.id);
}
