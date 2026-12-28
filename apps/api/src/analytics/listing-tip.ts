import type { ListingStatus } from '@argus/types';

/** Satıcıya ilan başına en çok bir öneri (ADR-0125). */
export const LISTING_TIPS = ['PHOTOS', 'PRICE', 'PROMOTE'] as const;
export type ListingTip = (typeof LISTING_TIPS)[number];

/** Bundan az fotoğraflı ilana fotoğraf önerilir. */
export const FEW_PHOTOS = 3;
/** Bu kadar görülüp hiç mesaj ve satış getirmeyen ilanın fiyatına bakılır. */
export const MANY_VIEWS = 50;
/** Bu sayının altında görülen ilan öne çıkarılabilir. */
export const FEW_VIEWS = 10;

/** Yalnızca yayındaki ilana: önce fotoğraf, sonra fiyat, sonra görünürlük. */
export function listingTip(input: {
  readonly status: ListingStatus;
  readonly photos: number;
  readonly views: number;
  readonly conversations: number;
  readonly orders: number;
}): ListingTip | null {
  if (input.status !== 'ACTIVE') return null;
  if (input.photos < FEW_PHOTOS) return 'PHOTOS';
  if (input.conversations > 0 || input.orders > 0) return null;
  if (input.views >= MANY_VIEWS) return 'PRICE';
  return input.views < FEW_VIEWS ? 'PROMOTE' : null;
}
