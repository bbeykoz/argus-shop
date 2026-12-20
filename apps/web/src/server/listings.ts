import { cache } from 'react';
import {
  isUuid,
  type CategoryNode,
  type CategoryPage,
  type CategorySchema,
  type ListingCard,
  type OwnListing,
  type PlaceView,
  type PublicListing,
} from '../lib/listing-api';
import { api } from './api';
import { cachedPublic, PUBLIC_TTL } from './public-cache';
import { currentUser } from './session';

/** Sayfa çiziminde kullanılan okumalar (istek başına bir kez). */

export const loadOwnListing = cache(async (id: string): Promise<OwnListing | null> => {
  if (!isUuid(id)) return null;
  const result = await api<OwnListing>(`/v1/me/listings/${id}`);
  return result.ok ? result.data : null;
});

export const loadCategoryTree = cache(async (): Promise<readonly CategoryNode[]> => {
  const result = await cachedPublic<CategoryNode[]>('/v1/categories', PUBLIC_TTL.catalog);
  return result.ok ? result.data : [];
});

export const loadCategorySchema = cache(async (id: string): Promise<CategorySchema | null> => {
  if (!isUuid(id)) return null;
  const result = await cachedPublic<CategorySchema>(
    `/v1/categories/${id}/attributes`,
    PUBLIC_TTL.catalog,
  );
  return result.ok ? result.data : null;
});

export const loadPlaces = cache(async (parent?: string): Promise<readonly PlaceView[]> => {
  if (parent !== undefined && !isUuid(parent)) return [];
  const query = parent ? `?parent=${parent}` : '';
  const result = await cachedPublic<PlaceView[]>(`/v1/places${query}`, PUBLIC_TTL.places);
  return result.ok ? result.data : [];
});

/** Herkese açık ilan (bulunulan marketin); yoksa veya yayında değilse null. */
export const loadPublicListing = cache(async (id: string): Promise<PublicListing | null> => {
  if (!isUuid(id)) return null;
  const result = await api<PublicListing>(`/v1/listings/${id}`, { auth: false });
  return result.ok ? result.data : null;
});

export const loadSimilar = cache(async (id: string): Promise<readonly ListingCard[]> => {
  if (!isUuid(id)) return [];
  const result = await api<ListingCard[]>(`/v1/listings/${id}/similar`, { auth: false });
  return result.ok ? result.data : [];
});

const SLUG = /^[a-z0-9-]{1,120}$/;

export const loadCategoryPage = cache(async (slug: string): Promise<CategoryPage | null> => {
  if (!SLUG.test(slug)) return null;
  const result = await cachedPublic<CategoryPage>(
    `/v1/categories/slug/${slug}`,
    PUBLIC_TTL.catalog,
  );
  return result.ok ? result.data : null;
});

/** Kalp düğmeleri: girişliyse verilen ilanlardan favoride olanlar. */
export async function loadFavoriteIds(ids: readonly string[]): Promise<ReadonlySet<string>> {
  const valid = ids.filter(isUuid).slice(0, 50);
  if (valid.length === 0 || !(await currentUser())) return new Set();
  const result = await api<{ ids: string[] }>(`/v1/me/favorites/ids?ids=${valid.join(',')}`);
  return new Set(result.ok ? result.data.ids : []);
}
