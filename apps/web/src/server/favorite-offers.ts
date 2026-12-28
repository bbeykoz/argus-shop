import type { FavoriteOffer, FavoriteOfferOptions } from '../lib/favorite-offer';
import { isUuid } from '../lib/listing-api';
import { api } from './api';

/** Satıcının özel fiyat ekranı (başkasının ilanı null). */
export async function loadFavoriteOfferOptions(
  listingId: string,
): Promise<FavoriteOfferOptions | null> {
  if (!isUuid(listingId)) return null;
  const result = await api<FavoriteOfferOptions>(`/v1/me/listings/${listingId}/favorite-offer`);
  return result.ok ? result.data : null;
}

/** Alıcının favorisindeki ilanda süren özel fiyat. */
export async function loadFavoriteOffer(listingId: string): Promise<FavoriteOffer | null> {
  const result = await api<{ items: readonly FavoriteOffer[] }>(
    `/v1/me/favorite-offers?ids=${listingId}`,
  );
  return result.ok ? (result.data.items[0] ?? null) : null;
}
