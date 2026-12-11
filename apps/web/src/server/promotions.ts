import { isUuid } from '../lib/listing-api';
import type { PromotionOptions } from '../lib/promotions';
import { api } from './api';

/** İlanın öne çıkarma ekranı (yalnızca sahibine; başkasının ilanı null). */
export async function loadPromotionOptions(listingId: string): Promise<PromotionOptions | null> {
  if (!isUuid(listingId)) return null;
  const result = await api<PromotionOptions>(`/v1/me/listings/${listingId}/promotions`);
  return result.ok ? result.data : null;
}
