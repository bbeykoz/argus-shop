import { transliterateBg } from '@argus/i18n';
import type { Locale } from '@argus/types';

/**
 * Eşleştirme için metin katlama (ADR-0014). Amaç, kuralların yazım oyunlarıyla atlatılmasını
 * zorlaştırmaktır; çıktı yalnızca karşılaştırmada kullanılır, gösterilmez.
 *
 * Sıra önemlidir:
 * 1. NFKC (tam genişlikte harfler, ligatürler) ve görünmez karakterlerin silinmesi.
 * 2. Dile göre küçük harf: Türkçe I/İ kuralı yalnızca `tr` metinde (CLAUDE.md 6.2).
 * 3. Kiril: Latin harflerle karışık kelimede görsel benzerler Latin'e (раypal → paypal),
 *    tamamı Kiril kelimede resmî Bulgarca transliterasyon (оръжие → orazhie). Aksanlar
 *    silinmeden önce yapılır (й → и olmasın).
 * 4. Aksanlar silinir (ş → s, ğ → g), ı → i.
 * 5. Harf içeren kelimede rakam ve sembol taklitleri harfe (s1l@h → silah).
 * 6. Harf ve rakam dışı her şey boşluk; tek harflerin dizisi birleşir (s.i.l.a.h → silah).
 * 7. Üç ve daha fazla tekrar eden harf teke iner (silaaah → silah).
 */
export function foldWords(text: string, locale: Locale): string[] {
  let value = text.normalize('NFKC').replace(INVISIBLE, '');
  value =
    locale === 'tr'
      ? value.replace(/I/g, 'ı').replace(/İ/g, 'i').toLocaleLowerCase('tr')
      : value.replace(/İ/g, 'i').toLowerCase();
  value = value.replace(/[\p{L}\p{N}@$]+/gu, foldToken);
  value = value.normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i');
  // Bulgarca dışı Kiril harfler (ы, э) transliterasyondan geçmez; kelimede kalır.
  const tokens = value.split(/[^a-z0-9Ѐ-ӿ]+/u).filter(Boolean);
  return mergeSingles(tokens).map((t) => t.replace(/(\p{L})\1{2,}/gu, '$1'));
}

/** Kuralın kelimeleri: metinle aynı katlama. */
export const foldTerm = (term: string, locale: Locale | null) => foldWords(term, locale ?? 'en');

// Sıfır genişlikli boşluk/birleştirici, yumuşak tire, BOM, yön işaretleri.
const INVISIBLE = /[\u00AD\u180E\u200B-\u200F\u2028-\u202E\u2060-\u2064\uFEFF]/g;
const CYRILLIC = /\p{Script=Cyrillic}/u;
const LATIN = /[a-z]/;
/** Latin harfe görsel olarak benzeyen Kiril harfler (yalnızca karışık kelimede). */
const LOOKALIKE: Readonly<Record<string, string>> = {
  а: 'a',
  в: 'b',
  е: 'e',
  ѐ: 'e',
  к: 'k',
  м: 'm',
  н: 'h',
  о: 'o',
  р: 'p',
  с: 'c',
  т: 't',
  у: 'y',
  х: 'x',
  і: 'i',
  ј: 'j',
  ѕ: 's',
};
const LEET: Readonly<Record<string, string>> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  $: 's',
};

function foldToken(token: string): string {
  let out = token;
  if (CYRILLIC.test(out)) {
    out = LATIN.test(out) ? out.replace(/\p{Script=Cyrillic}/gu, (c) => LOOKALIKE[c] ?? c) : out;
    out = transliterateBg(out);
  }
  // Yalnızca harf içeren kelimede: fiyatlar ve sayılar olduğu gibi kalır.
  if (/\p{L}/u.test(out)) out = out.replace(/[013457@$]/g, (c) => LEET[c] ?? c);
  else out = out.replace(/[@$]/g, ' ');
  return out;
}

/** Ardışık en az üç tek harfli kelime birleşir: "s i l a h" → "silah". */
function mergeSingles(tokens: readonly string[]): string[] {
  const out: string[] = [];
  let run: string[] = [];
  const flush = () => {
    if (run.length >= 3) out.push(run.join(''));
    else out.push(...run);
    run = [];
  };
  for (const token of tokens) {
    if (token.length === 1 && /\p{L}/u.test(token)) run.push(token);
    else {
      flush();
      out.push(token);
    }
  }
  flush();
  return out;
}
