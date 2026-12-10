import type { ChatPage, CodePage, CodeStatus, DeliveryDetails } from '../lib/digital';
import { isUuid } from '../lib/listing-api';
import { PUBLIC_ID } from '../lib/orders';
import { api } from './api';

/**
 * Dijital teslim okumaları (Faz 6g). Kodlar ve hesap bilgileri burada okunmaz: her gösterim
 * kaydedildiği için yalnızca kullanıcının düğmesiyle (sunucu işlemi) alınır.
 */

/** Elle teslimin ayrıntısı: alıcının teslim bilgisi, satıcının notu ve kanıtlar. */
export async function loadDeliveryDetails(id: string): Promise<DeliveryDetails | null> {
  if (!PUBLIC_ID.test(id)) return null;
  const result = await api<DeliveryDetails>(`/v1/orders/${id}/delivery`);
  return result.ok ? result.data : null;
}

/** Aracılı devrin sohbetinin son sayfası. */
export async function loadOrderChat(id: string): Promise<ChatPage | null> {
  if (!PUBLIC_ID.test(id)) return null;
  const result = await api<ChatPage>(`/v1/orders/${id}/chat`);
  return result.ok ? result.data : null;
}

/** Satıcının kod deposu (anında teslimli ilan); ilan kodlu değilse null. */
export async function loadListingCodes(
  listingId: string,
  status?: CodeStatus,
  cursor?: string,
): Promise<CodePage | null> {
  if (!isUuid(listingId)) return null;
  const params = new URLSearchParams();
  if (status) params.set('status', status);
  if (cursor && isUuid(cursor)) params.set('cursor', cursor);
  const search = params.toString();
  const result = await api<CodePage>(
    `/v1/me/listings/${listingId}/codes${search ? `?${search}` : ''}`,
  );
  return result.ok ? result.data : null;
}
