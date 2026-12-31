/**
 * Başlıktaki arama kutusunun öneri paneli (giydirme a): API önerilerini gruplar, eşleşen parçayı
 * vurgular. Bağlantılar next-intl iç yollarıdır (dil öneki ve çevrilmiş yol `Link`'te eklenir).
 */

export interface SuggestResponse {
  readonly categories: readonly {
    readonly id: string;
    readonly name: string;
    readonly slug: string;
    readonly parents: readonly string[];
    /** Adres parçaları, kökten kategoriye. */
    readonly path: readonly string[];
  }[];
  readonly queries: readonly string[];
}

export type SuggestHref =
  | { readonly pathname: '/search'; readonly query: { readonly q: string } }
  | { readonly pathname: '/[...path]'; readonly params: { readonly path: string[] } };

export interface SuggestItem {
  readonly label: string;
  readonly hint?: string;
  readonly href: SuggestHref;
}

export interface SuggestGroup {
  readonly kind: 'query' | 'category';
  readonly items: readonly SuggestItem[];
}

export function suggestGroups(data: SuggestResponse): SuggestGroup[] {
  const groups: SuggestGroup[] = [
    {
      kind: 'query',
      items: data.queries.map((q) => ({ label: q, href: { pathname: '/search', query: { q } } })),
    },
    {
      kind: 'category',
      items: data.categories.map((c) => ({
        label: c.name,
        ...(c.parents.length > 0 ? { hint: c.parents.join(' › ') } : {}),
        href: { pathname: '/[...path]', params: { path: [...c.path] } },
      })),
    },
  ];
  return groups.filter((g) => g.items.length > 0);
}

/** Tek karakteri tek karaktere katlar: konumlar korunur (vurgu için). */
function foldChar(char: string): string {
  if (char === 'İ' || char === 'ı' || char === 'I') return 'i';
  return char.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().charAt(0) || char;
}

/** Arama karşılaştırması için katlanmış metin: küçük harf, aksansız, Türkçe İ/ı tek harf. */
export const foldText = (text: string) => [...text].map(foldChar).join('');

export interface HighlightPart {
  readonly text: string;
  readonly match: boolean;
}

/** Etiketteki ilk eşleşme ayrı parça; Türkçe harf ve aksan farkı önemsenmez. */
export function highlight(label: string, query: string): HighlightPart[] {
  const needle = foldText(query.trim());
  const chars = [...label];
  const at = needle ? foldText(label).indexOf(needle) : -1;
  if (at < 0) return [{ text: label, match: false }];
  const end = at + [...needle].length;
  return [
    { text: chars.slice(0, at).join(''), match: false },
    { text: chars.slice(at, end).join(''), match: true },
    { text: chars.slice(end).join(''), match: false },
  ].filter((p) => p.text !== '');
}

/** Hızlı yazarken eski isteğin yanıtı yenisini ezmesin: yalnızca son sıradaki kabul edilir. */
export function latestOnly<T>() {
  let latest = 0;
  return {
    next: (): number => ++latest,
    /** Bekleyen tüm yanıtları geçersiz kılar (ör. kutu boşaltıldı). */
    cancel: (): void => {
      latest += 1;
    },
    accept: (seq: number, value: T): T | undefined => (seq === latest ? value : undefined),
  };
}
