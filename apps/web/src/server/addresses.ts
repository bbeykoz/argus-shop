import { cache } from 'react';
import type { AddressBookView } from '../lib/addresses';
import { api } from './api';

const EMPTY: AddressBookView = { items: [], max: 0 };

/** Üyenin kayıtlı adresleri; alınamazsa ödeme formu yalnızca yeni adresle çalışır. */
export const loadAddressBook = cache(async (): Promise<AddressBookView> => {
  const result = await api<AddressBookView>('/v1/me/addresses');
  return result.ok ? result.data : EMPTY;
});

/**
 * "Bu adresi kaydet": sipariş açıldıktan sonra çağrılır. Sınır doluysa ya da servis yanıt
 * vermezse sipariş etkilenmez.
 */
export async function rememberAddress(address: Readonly<Record<string, string>>): Promise<void> {
  await api('/v1/me/addresses', { method: 'POST', body: { address } }).catch(() => null);
}
