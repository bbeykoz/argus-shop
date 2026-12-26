import type { CategoryLanding } from '@argus/config';
import type { CategoryNode, ListingCard } from './listing-api';
import type { SearchState } from './search-url';

export interface FinderCategory {
  readonly id: string;
  readonly key: string;
  readonly name: string;
  /** Kategori sayfasının adresi: form buraya gönderilir. */
  readonly href: string;
  readonly count: number;
}

/** Giriş bölümü yalnızca süzgeçsiz ilk sayfadadır; arama başlayınca yer sonuçlara kalır. */
export function isLanding({
  categoryId: _category,
  attributes,
  page,
  // Emlak panelinin sekmesi süzgeç değildir (giydirme b4).
  tab: _tab,
  ...rest
}: SearchState) {
  return (
    (page ?? 1) === 1 &&
    Object.keys(attributes).length === 0 &&
    Object.values(rest).every((value) => value === undefined)
  );
}

/** Seçicinin sekmeleri, yapılandırma sırasıyla; ağaçta olmayan (markette kapalı) atlanır. */
export function finderCategories(
  landing: CategoryLanding,
  root: CategoryNode,
  counts: ReadonlyMap<string, number>,
  hrefOf: (node: CategoryNode) => string,
): FinderCategory[] {
  return (landing.finder?.categories ?? []).flatMap((key) => {
    const node = root.children.find((child) => child.key === key);
    if (!node) return [];
    return [
      {
        id: node.id,
        key: node.key,
        name: node.name,
        href: hrefOf(node),
        count: counts.get(node.id) ?? 0,
      },
    ];
  });
}

/** Ücretli vitrin önce gelir; kalan yer fotoğraflı yeni ilanlarla dolar (ayrı başlıkla gösterilir). */
export function fillShowcase<T extends Pick<ListingCard, 'id' | 'cover'>>(
  promoted: readonly T[],
  latest: readonly T[],
  size: number,
): { readonly paid: readonly T[]; readonly fresh: readonly T[] } {
  const paid = promoted.slice(0, size);
  const shown = new Set(paid.map((card) => card.id));
  const fresh = latest
    .filter((card) => card.cover && !shown.has(card.id))
    .slice(0, size - paid.length);
  return { paid, fresh };
}
