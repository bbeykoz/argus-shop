import 'server-only';
import { isUuid } from '../lib/listing-api';
import type { MyViewings, OpenViewings, ViewingPlan, ViewingView } from '../lib/viewings';
import { api } from './api';

/** İlanın boş gezme saatleri; yanıt alınamazsa boş liste (sayfa randevusuz açılır). */
export async function loadOpenViewings(listingId: string): Promise<OpenViewings> {
  const result = await api<OpenViewings>(`/v1/listings/${listingId}/viewings`);
  return result.ok ? result.data : { slotMinutes: 30, slots: [] };
}

/** Kullanıcının gelecek randevuları; alınamazsa null. */
export async function loadMyViewings(): Promise<MyViewings | null> {
  const result = await api<MyViewings>('/v1/me/viewings');
  return result.ok ? result.data : null;
}

/** Alıcının bu ilandaki randevusu. */
export async function loadListingViewing(listingId: string): Promise<ViewingView | null> {
  const result = await api<MyViewings>(`/v1/me/viewings?listing=${listingId}`);
  return result.ok ? (result.data.items.find((item) => item.role === 'BUYER') ?? null) : null;
}

/** Satıcının saat ekranı (başkasının ilanı null). */
export async function loadViewingPlan(listingId: string): Promise<ViewingPlan | null> {
  if (!isUuid(listingId)) return null;
  const result = await api<ViewingPlan>(`/v1/me/viewings/listings/${listingId}`);
  return result.ok ? result.data : null;
}
