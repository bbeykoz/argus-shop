/**
 * Bulgarca → Latin transliterasyonu (Bulgaristan Transliterasyon Kanunu, 2009 "streamlined"
 * sistem). Slug'lar (Faz 2), arama eşleştirmesi (Faz 3) ve ad karşılaştırması (IBAN sahibi)
 * için ortak (CLAUDE.md 6.2).
 */
const BG_TO_LATIN: Readonly<Record<string, string>> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'sht',
  ъ: 'a',
  ь: 'y',
  ю: 'yu',
  я: 'ya',
};

export function transliterateBg(text: string): string {
  // Kural: kelime sonundaki "ия" → "ia" (София → Sofia). Ülke adı "Bulgaria" kanunda istisnadır.
  const withEndings = text.replace(/ия(?=$|[^\p{L}])/gu, 'ia').replace(/ИЯ(?=$|[^\p{L}])/gu, 'IA');
  let out = '';
  const chars = [...withEndings];
  for (let i = 0; i < chars.length; i += 1) {
    const char = chars[i]!;
    const lower = char.toLowerCase();
    const latin = BG_TO_LATIN[lower];
    if (latin === undefined) {
      out += char;
      continue;
    }
    if (char === lower) {
      out += latin;
      continue;
    }
    // Büyük harf: sonraki harf de büyükse tamamı büyük (ЖИВКОВ → ZHIVKOV), değilse ilk harf (Жана → Zhana).
    const next = chars[i + 1];
    const nextUpper = next !== undefined && next !== next.toLowerCase();
    out += nextUpper ? latin.toUpperCase() : latin.charAt(0).toUpperCase() + latin.slice(1);
  }
  return out;
}

/**
 * Ad karşılaştırması için katlama: Kiril → Latin, aksan ve Türkçe karakterler sadeleşir
 * (Ş→S, ı→I), büyük harf, harf olmayanlar boşluk. Banka kayıtlarındaki "AYSE YILMAZ" ile
 * "Ayşe Yılmaz" aynı sonucu verir.
 */
export function foldForComparison(text: string): string {
  return transliterateBg(text)
    .replace(/ı/g, 'i')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}

/**
 * Adlardan biri yazılan metne uyuyor mu: kelime başından, büyük harf, aksan ve alfabe farkı
 * olmadan. Uzun seçenek listelerindeki arama (marka, seri) bunu kullanır.
 */
export function matchesName(names: readonly string[], query: string): boolean {
  const wanted = foldForComparison(query);
  return !wanted || names.some((name) => ` ${foldForComparison(name)}`.includes(` ${wanted}`));
}

/** Yazılan her kelime metindeki bir kelimenin başına uyuyor mu; sıra önemsiz. */
export function matchesWords(text: string, query: string): boolean {
  const words = foldForComparison(query).split(' ').filter(Boolean);
  const target = ` ${foldForComparison(text)}`;
  return words.every((word) => target.includes(` ${word}`));
}

/** Karşılaştırma için bitişik yazım: "Counter-Strike 2" ve "counterstrike2" aynıdır. */
export const squeezeName = (text: string): string => foldForComparison(text).replaceAll(' ', '');

/** Yazılan metin oyunun adına, kısa değerine ("cs2") ya da baş harflerine ("lol") uyuyor mu? */
export function matchesGame(
  game: { readonly value: string; readonly name: string },
  query: string,
): boolean {
  const wanted = squeezeName(query);
  if (!wanted) return true;
  if (squeezeName(game.name).includes(wanted) || squeezeName(game.value).includes(wanted)) {
    return true;
  }
  const initials = foldForComparison(game.name)
    .split(' ')
    .map((word) => word.charAt(0))
    .join('');
  return wanted.length > 1 && initials.startsWith(wanted);
}

/** İki kişi adı aynı kelimelerden mi oluşuyor (sıra ve yazım farkı önemsiz)? */
export function sameName(a: string, b: string): boolean {
  const tokens = (s: string) => foldForComparison(s).split(' ').filter(Boolean).sort().join(' ');
  const left = tokens(a);
  return left.length > 0 && left === tokens(b);
}

/**
 * URL parçası: küçük harf, Latin, tireyle ayrılmış (CLAUDE.md 6.2). Bulgarca resmî
 * transliterasyonla (Автомобили → avtomobili), Türkçe harfler sadeleşerek (Çocuk Giyim →
 * cocuk-giyim) çevrilir. `&` ve harf olmayanlar tire olur; en fazla `maxLength` karakter.
 */
export function slugify(text: string, maxLength = 80): string {
  const slug = transliterateBg(text)
    .replace(/[İI]/g, 'i')
    .replace(/ı/g, 'i')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug.slice(0, maxLength).replace(/-+$/, '');
}
