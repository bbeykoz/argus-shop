import type { Locale } from '@argus/types';
import { LOCALES } from '@argus/types';

/** Instagram ve WhatsApp hikâyesinin ölçüsü. */
export const STORY_SIZE = { width: 1080, height: 1920 } as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** İlanın hikâye kartının adresi (ADR-0150). */
export const storyPath = (locale: Locale, listingId: string): string =>
  `/share/${locale}/story/${listingId}.png`;

/** Adresteki dil ve ilan; tanınmayan adres `null`. */
export function parseStory(
  locale: string,
  file: string,
): { readonly locale: Locale; readonly listingId: string } | null {
  const known = LOCALES.find((l) => l === locale);
  const listingId = file.endsWith('.png') ? file.slice(0, -'.png'.length) : '';
  return known && UUID.test(listingId) ? { locale: known, listingId } : null;
}

/** Yazı tipinde olan karakterler: Latin, Kiril, noktalama ve para simgeleri. */
const UNDRAWABLE =
  /[^\u0020-\u007e\u00a0-\u024f\u0400-\u04ff\u2010-\u2027\u2030-\u203a\u20a0-\u20bf\u2116]/gu;

/**
 * Karta yazılacak kullanıcı metni. Yazı tipinde olmayan karakter (emoji, başka alfabe) atılır:
 * kalsaydı çizim kütüphanesi onu dış bir siteden indirmeye çalışırdı.
 */
export const storyText = (text: string): string =>
  text.normalize('NFC').replace(/\s/gu, ' ').replace(UNDRAWABLE, '').replace(/ {2,}/g, ' ').trim();

/** Başlık iki satırı geçmez: uzun başlık küçülür. */
export const storyTitleSize = (title: string): number =>
  title.length <= 26 ? 68 : title.length <= 52 ? 56 : 46;

/** Fiyat tek satırdır: uzun tutar küçülür. */
export const storyPriceSize = (price: string): number => (price.length <= 12 ? 104 : 80);

/** İndirim yüzdesi (tam sayı); fiyat düşmediyse ya da %1'den azsa null. */
export function dropPercent(
  price: { readonly amountMinor: number } | null,
  previous: { readonly amountMinor: number } | null,
): number | null {
  if (!price || !previous || previous.amountMinor <= price.amountMinor) return null;
  const percent = Math.floor(
    ((previous.amountMinor - price.amountMinor) * 100) / previous.amountMinor,
  );
  return percent > 0 ? percent : null;
}
