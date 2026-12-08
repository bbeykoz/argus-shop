'use server';

import type { Currency, Locale } from '@argus/types';
import { getTranslations } from 'next-intl/server';
import { revalidatePath } from 'next/cache';
import { parseBrowseParams } from '../../lib/browse';
import { text, type FormState } from '../../lib/form-state';
import { isUuid } from '../../lib/listing-api';
import { api } from '../api';
import { failure, success } from '../form';

/** Favoriler, favori listeleri, kayıtlı aramalar ve şikâyet (Faz 2e). */

async function invalid<T = undefined>(): Promise<FormState<T>> {
  const t = await getTranslations('listing.errors');
  return { status: 'error', message: t('notFound') };
}

function refreshFavorites() {
  revalidatePath('/[locale]/account/favorites', 'page');
}

/** Kalp düğmesi: ekler veya çıkarır (ikisi de idempotent). */
export async function toggleFavoriteAction(
  listingId: string,
  add: boolean,
): Promise<FormState<{ favorite: boolean }>> {
  if (!isUuid(listingId)) return invalid();
  const result = add
    ? await api(`/v1/me/favorites/${listingId}`, { method: 'PUT', body: {} })
    : await api(`/v1/me/favorites/${listingId}`, { method: 'DELETE' });
  if (!result.ok) return failure(result.error);
  refreshFavorites();
  return { status: 'success', data: { favorite: add } };
}

/** Favorinin listesi veya fiyat düşüşü bildirimi. */
export async function updateFavoriteAction(
  listingId: string,
  input: { readonly listId?: string | null; readonly notify?: boolean },
): Promise<FormState> {
  if (!isUuid(listingId) || (input.listId && !isUuid(input.listId))) return invalid();
  const result = await api(`/v1/me/favorites/${listingId}`, { method: 'PATCH', body: input });
  if (!result.ok) return failure(result.error);
  refreshFavorites();
  return { status: 'success' };
}

/** Bütün favorilerde fiyat düşüşü e-postası (e-postadaki "kapat" bağlantısının hedefi). */
export async function favoriteNotifyAllAction(notify: boolean): Promise<FormState> {
  const result = await api('/v1/me/favorites/notify', { method: 'PUT', body: { notify } });
  if (!result.ok) return failure(result.error);
  refreshFavorites();
  return success(await messageFor('notifySaved'));
}

export async function createFavoriteListAction(
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const name = text(form, 'name') ?? '';
  const result = await api('/v1/me/favorite-lists', { method: 'POST', body: { name } });
  if (!result.ok) return failure(result.error, { name });
  refreshFavorites();
  return success(await messageFor('listCreated'));
}

export async function deleteFavoriteListAction(id: string): Promise<FormState> {
  if (!isUuid(id)) return invalid();
  const result = await api(`/v1/me/favorite-lists/${id}`, { method: 'DELETE' });
  if (!result.ok) return failure(result.error);
  refreshFavorites();
  return { status: 'success' };
}

async function messageFor(key: 'notifySaved' | 'listCreated'): Promise<string> {
  const t = await getTranslations('web.favorites');
  return t(key);
}

// --- Kayıtlı aramalar ---------------------------------------------------------------------------

/**
 * Kategori sayfasındaki "Aramayı kaydet": filtreler sayfanın adres çubuğundaki biçimle gelir
 * (gizli alanlar), API biçimine burada çevrilir.
 */
export async function saveSearchAction(
  context: {
    readonly categoryId: string | null;
    readonly currency: Currency;
    readonly locale: Locale;
  },
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  if (context.categoryId && !isUuid(context.categoryId)) return invalid();
  const name = text(form, 'name') ?? '';
  const params = Object.fromEntries(
    ['place', 'min', 'max', 'sort'].map((key) => [key, text(form, key)]),
  );
  const { cursor: _cursor, ...filters } = parseBrowseParams(
    params,
    context.currency,
    context.locale,
  );
  const result = await api('/v1/me/saved-searches', {
    method: 'POST',
    body: { name, categoryId: context.categoryId, filters },
  });
  if (!result.ok) return failure(result.error, { name });
  revalidatePath('/[locale]/account/saved-searches', 'page');
  const t = await getTranslations('web.savedSearches');
  return success(t('saved'));
}

export async function updateSavedSearchAction(
  id: string,
  input: { readonly notify: boolean },
): Promise<FormState> {
  if (!isUuid(id)) return invalid();
  const result = await api(`/v1/me/saved-searches/${id}`, { method: 'PATCH', body: input });
  if (!result.ok) return failure(result.error);
  revalidatePath('/[locale]/account/saved-searches', 'page');
  return { status: 'success' };
}

export async function deleteSavedSearchAction(id: string): Promise<FormState> {
  if (!isUuid(id)) return invalid();
  const result = await api(`/v1/me/saved-searches/${id}`, { method: 'DELETE' });
  if (!result.ok) return failure(result.error);
  revalidatePath('/[locale]/account/saved-searches', 'page');
  return { status: 'success' };
}

// --- Şikâyet ------------------------------------------------------------------------------------

export async function reportListingAction(
  listingId: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isUuid(listingId)) return invalid();
  const reason = text(form, 'reason') ?? '';
  const note = text(form, 'note');
  const result = await api(`/v1/listings/${listingId}/reports`, {
    method: 'POST',
    body: { reason, ...(note ? { note } : {}) },
  });
  if (!result.ok) return failure(result.error, { reason, note: note ?? '' });
  const t = await getTranslations('web.report');
  return success(t('sent'));
}
