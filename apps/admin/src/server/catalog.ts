import type { Market } from '@argus/types';
import type { AdminAttribute, AdminCategory, AdminOption } from '../lib/catalog';
import { marketSegment } from '../lib/staff';
import { api, type ApiResult } from './api';

/** Katalog yönetimi okuma uçları (`/v1/admin/:market/catalog`). */
export function catalogPath(market: Market, path: string): string {
  return `/v1/admin/${marketSegment(market)}/catalog${path}`;
}

export function loadCategories(market: Market): Promise<ApiResult<AdminCategory[]>> {
  return api<AdminCategory[]>(catalogPath(market, '/categories'));
}

export function loadAttributes(
  market: Market,
  categoryId: string,
): Promise<ApiResult<AdminAttribute[]>> {
  return api<AdminAttribute[]>(
    catalogPath(market, `/categories/${encodeURIComponent(categoryId)}/attributes`),
  );
}

export function loadOptions(
  market: Market,
  attributeId: string,
  parent?: string,
): Promise<ApiResult<AdminOption[]>> {
  const query = parent ? `?parent=${encodeURIComponent(parent)}` : '';
  return api<AdminOption[]>(
    catalogPath(market, `/attributes/${encodeURIComponent(attributeId)}/options${query}`),
  );
}
