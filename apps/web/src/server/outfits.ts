import { OUTFIT_SLOTS, OUTFITS, type OutfitSlot, type OutfitStyle } from '@argus/config';
import type { CategoryNode, SearchResult } from '../lib/listing-api';
import type { OutfitPicks, OutfitProduct, OutfitRail } from '../lib/outfits';
import { loadCategoryTree, loadPublicListing } from './listings';
import { cachedPublic, PUBLIC_TTL } from './public-cache';

const RAIL_SIZE = 16;

const findByKey = (nodes: readonly CategoryNode[], key: string): CategoryNode | undefined => {
  for (const node of nodes) {
    if (node.key === key) return node;
    const found = findByKey(node.children, key);
    if (found) return found;
  }
  return undefined;
};

/** Bağlantıyla gelen parça; satıştan kalktıysa veya başka bir parçanın yerine yazıldıysa null. */
async function pinned(id: string | undefined, category: string): Promise<OutfitProduct | null> {
  if (!id) return null;
  const listing = await loadPublicListing(id);
  if (listing?.status !== 'ACTIVE' || !listing.cartable || !listing.price) return null;
  if (listing.stock?.max === 0 || !listing.category.path.some(({ key }) => key === category)) {
    return null;
  }
  return {
    id: listing.id,
    slug: listing.slug,
    title: listing.title,
    cover: listing.photos[0]?.thumb ?? null,
    price: listing.price,
    store: listing.seller.store
      ? { slug: listing.seller.store.slug, name: listing.seller.store.name }
      : null,
  };
}

/**
 * Kombinin rafları (ADR-0145): her parçada mağazaların en beğenilen ürünleri, bağlantıdaki ürün en
 * başta. Ürünü olmayan parça dönmez.
 */
export async function loadOutfitRails(
  style: OutfitStyle,
  picks: OutfitPicks = {},
  slots: readonly OutfitSlot[] = OUTFIT_SLOTS,
): Promise<readonly OutfitRail[]> {
  const tree = await loadCategoryTree();
  const rails = await Promise.all(
    slots.map(async (slot): Promise<OutfitRail> => {
      const key = OUTFITS[style][slot];
      const category = findByKey(tree, key);
      if (!category) return { slot, products: [] };
      const [found, first] = await Promise.all([
        cachedPublic<SearchResult>(
          `/v1/search?store=true&safePay=true&photos=true&category=${category.id}&sort=popular&size=${RAIL_SIZE}`,
          PUBLIC_TTL.discovery,
        ),
        pinned(picks[slot], key),
      ]);
      const products = (found.ok ? found.data.items : []).flatMap((item): OutfitProduct[] =>
        item.price && item.stock?.left !== 0 && item.id !== first?.id
          ? [
              {
                id: item.id,
                slug: item.slug,
                title: item.title,
                cover: item.cover,
                price: item.price,
                store: item.store ? { slug: item.store.slug, name: item.store.name } : null,
              },
            ]
          : [],
      );
      return { slot, products: first ? [first, ...products] : products };
    }),
  );
  return rails.filter(({ products }) => products.length > 0);
}
