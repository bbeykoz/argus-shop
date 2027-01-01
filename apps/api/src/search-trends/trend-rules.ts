import { foldForComparison } from '@argus/i18n';
import type { Locale, Market } from '@argus/types';
import { addDays } from '../finance/finance-dashboard.service.js';

/** Sayılan aramanın sınırları: uzun cümle ve tek harf trend olmaz. */
export const TREND_MIN_LENGTH = 2;
export const TREND_MAX_LENGTH = 40;
export const TREND_MAX_WORDS = 5;

/** Günün sayacı: yazılan metin → arayan kişi sayısı. Kişi bilgisi tutulmaz. */
export const trendKey = (market: Market, day: string) =>
  `search-trends:${market.toLowerCase()}:count:${day}`;
/**
 * Aynı kişinin aynı gün aynı aramayı yeniden sayısa katmasını önleyen HyperLogLog. Eklenen değer
 * geri okunamaz; adres saklanmaz. Baş harfe göre bölünür: küme büyüdükçe yeni değeri atlamasın.
 */
export const trendSeenKey = (market: Market, day: string, folded: string) =>
  `search-trends:${market.toLowerCase()}:seen:${day}:${folded.slice(0, 1)}`;

/** Gösterilecek yazım: tek boşluk, küçük harf (sayfanın diliyle). Uygun değilse `null`. */
export function trendText(
  raw: string,
  locale: Locale,
): { readonly text: string; readonly folded: string } | null {
  const text = raw.trim().replace(/\s+/g, ' ').toLocaleLowerCase(locale);
  const folded = foldForComparison(text);
  if (text.length < TREND_MIN_LENGTH || text.length > TREND_MAX_LENGTH) return null;
  if (folded.length < TREND_MIN_LENGTH || !/[A-Z]/.test(folded)) return null;
  if (text.split(' ').length > TREND_MAX_WORDS) return null;
  return { text, folded };
}

/** Pencerenin günleri, bugünden geriye. */
export const trendDays = (today: string, windowDays: number): string[] =>
  Array.from({ length: windowDays }, (_, i) => addDays(today, -i));

/**
 * Günlük sayaçlardan trend sırası. Aynı aramanın farklı yazımları (büyük harf, aksan, Latin/Kiril)
 * birleşir, en çok yazılan biçim gösterilir. Yakın günler ağır basar: bugün `windowDays`, en eski
 * gün 1. `minCount` kişiye ulaşmayan arama hiç görünmez.
 */
export function rankTrends(
  days: readonly Readonly<Record<string, string>>[],
  { minCount, size }: { readonly minCount: number; readonly size: number },
  allowed: (text: string) => boolean,
): string[] {
  const groups = new Map<string, { total: number; score: number; forms: Map<string, number> }>();
  days.forEach((counts, index) => {
    const weight = days.length - index;
    for (const [text, raw] of Object.entries(counts)) {
      const count = Number(raw);
      if (!Number.isInteger(count) || count <= 0) continue;
      const key = foldForComparison(text);
      const group = groups.get(key) ?? { total: 0, score: 0, forms: new Map<string, number>() };
      group.total += count;
      group.score += count * weight;
      group.forms.set(text, (group.forms.get(text) ?? 0) + count);
      groups.set(key, group);
    }
  });
  const result: string[] = [];
  for (const [, group] of [...groups]
    .filter(([, g]) => g.total >= minCount)
    .sort(([a, x], [b, y]) => y.score - x.score || a.localeCompare(b, 'en'))) {
    const text = [...group.forms].sort(([, x], [, y]) => y - x)[0]![0];
    if (allowed(text)) result.push(text);
    if (result.length === size) break;
  }
  return result;
}
