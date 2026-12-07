import { cache } from 'react';
import {
  isUuid,
  type CategoryNode,
  type CategorySchema,
  type OwnListing,
  type PlaceView,
} from '../lib/listing-api';
import { api } from './api';

/** Sayfa çiziminde kullanılan okumalar (istek başına bir kez). */

export const loadOwnListing = cache(async (id: string): Promise<OwnListing | null> => {
  if (!isUuid(id)) return null;
  const result = await api<OwnListing>(`/v1/me/listings/${id}`);
  return result.ok ? result.data : null;
});

export const loadCategoryTree = cache(async (): Promise<readonly CategoryNode[]> => {
  const result = await api<CategoryNode[]>('/v1/categories', { auth: false });
  return result.ok ? result.data : [];
});

export const loadCategorySchema = cache(async (id: string): Promise<CategorySchema | null> => {
  if (!isUuid(id)) return null;
  const result = await api<CategorySchema>(`/v1/categories/${id}/attributes`, { auth: false });
  return result.ok ? result.data : null;
});

export const loadPlaces = cache(async (parent?: string): Promise<readonly PlaceView[]> => {
  if (parent !== undefined && !isUuid(parent)) return [];
  const query = parent ? `?parent=${parent}` : '';
  const result = await api<PlaceView[]>(`/v1/places${query}`, { auth: false });
  return result.ok ? result.data : [];
});
