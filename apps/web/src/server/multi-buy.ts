import { cache } from 'react';
import type { SearchResult } from '../lib/listing-api';
import type { MultiBuyShelfItem, MultiBuyView, MyMultiBuys } from '../lib/multi-buy';
import type { PickProduct } from '../lib/product-picks';
import { STORE_SLUG } from '../lib/stores';
import { api } from './api';
import { loadPublicListing } from './listings';
import { cachedPublic, PUBLIC_TTL } from './public-cache';

/** Çoklu alım kampanyası okumaları (ADR-0144). Alınamazsa sayfa kampanyasız açılır. */

export const loadStoreMultiBuys = cache(async (slug: string): Promise<readonly MultiBuyView[]> => {
  if (!STORE_SLUG.test(slug)) return [];
  const result = await api<{ items: MultiBuyView[] }>(`/v1/multi-buy?store=${slug}`, {
    auth: false,
  });
  return result.ok ? result.data.items : [];
});

export async function loadMyMultiBuys(): Promise<MyMultiBuys | null> {
  const result = await api<MyMultiBuys>('/v1/me/multi-buy');
  return result.ok ? result.data : null;
}

export async function loadMultiBuyShelf(): Promise<readonly MultiBuyShelfItem[]> {
  const result = await cachedPublic<{ items: MultiBuyShelfItem[] }>(
    '/v1/multi-buy/shelf',
    PUBLIC_TTL.discovery,
  );
  return result.ok ? result.data.items : [];
}

const PRODUCTS_MAX = 24;

/** Kampanyanın paket kurucusundaki ürünler: kapsamda, satışta ve stokta olanlar. */
export async function loadMultiBuyProducts(
  sellerId: string,
  { category }: Pick<MultiBuyView, 'category'>,
): Promise<readonly PickProduct[]> {
  // Kategorisi bu markette kapalı kampanya hiçbir ürüne uymaz.
  if (category && !category.id) return [];
  const query = new URLSearchParams({
    seller: sellerId,
    sort: 'popular',
    size: String(PRODUCTS_MAX),
    interpret: 'false',
    ...(category?.id ? { category: category.id } : {}),
  });
  const result = await api<SearchResult>(`/v1/search?${query}`, { auth: false });
  if (!result.ok) return [];
  return result.data.items.flatMap(({ id, title, cover, price, safePayment, stock }) =>
    price && safePayment && stock?.left !== 0 ? [{ id, title, cover, price }] : [],
  );
}

/** Ürün sayfasından "Paketi kur" ile gelinen ürün; başka mağazanınsa veya alınamıyorsa null. */
export async function loadPickedProduct(
  id: string,
  sellerId: string,
): Promise<{ readonly product: PickProduct; readonly categoryKeys: readonly string[] } | null> {
  const listing = await loadPublicListing(id);
  if (!listing?.cartable || listing.seller.id !== sellerId || listing.stock?.max === 0) return null;
  const { title, price, photos, category } = listing;
  if (!price || listing.status !== 'ACTIVE') return null;
  return {
    product: { id: listing.id, title, cover: photos[0]?.thumb ?? null, price },
    categoryKeys: category.path.map((node) => node.key),
  };
}
