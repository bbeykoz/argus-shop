'use server';

import type { DeliveryOption, ListingStatus, Locale } from '@argus/types';
import { getTranslations } from 'next-intl/server';
import { revalidatePath } from 'next/cache';
import type { FormState } from '@argus/bff';
import {
  isUuid,
  type CategorySchema,
  type OptionView,
  type OwnListingVideo,
  type OwnPhoto,
  type PlaceView,
} from '../../lib/listing-api';
import { api, type ApiError, type FieldIssue } from '../api';
import { failure, success } from '../form';
import { isQuotaError } from '../../lib/stores';
import { fileField, uploadFile } from '../upload';

/** Sihirbazın gönderdiği ilan alanları (API şemasıyla aynı adlar). */
export interface ListingFields {
  readonly title?: string;
  readonly description?: string;
  readonly originalLocale?: Locale;
  readonly attributes?: Readonly<Record<string, unknown>>;
  readonly priceMinor?: number | null;
  readonly negotiable?: boolean;
  readonly swap?: boolean;
  readonly delivery?: readonly DeliveryOption[];
  readonly safePayment?: boolean;
  readonly parcelSize?: 'S' | 'M' | 'L';
  readonly shippingPayer?: 'BUYER' | 'SELLER';
  readonly depositMinor?: number | null;
  readonly placeId?: string | null;
  readonly neighborhood?: string | null;
  readonly categoryId?: string;
}

/** Ham alan hataları da döner: sihirbaz eksikleri adım adım gösterir. */
export interface ListingResult {
  readonly id?: string;
  readonly status?: ListingStatus;
  readonly issues?: readonly FieldIssue[];
  /** Kota aşımı (ADR-0057): hata mağaza paketlerine bağlanır. */
  readonly quota?: boolean;
}

/** İlan geçişinin sonucu: yalnızca kota aşımı işareti. */
export interface TransitionResult {
  readonly quota?: boolean;
}

async function invalidId<T = ListingResult>(): Promise<FormState<T>> {
  const t = await getTranslations('listing.errors');
  return { status: 'error', message: t('notFound') };
}

async function failed(error: ApiError): Promise<FormState<ListingResult>> {
  const state = await failure<ListingResult>(error);
  return { ...state, data: { issues: error.fields ?? [], quota: isQuotaError(error) } };
}

function refreshListings(id?: string) {
  revalidatePath('/[locale]/account/listings', 'page');
  if (id) revalidatePath('/[locale]/post-listing/[id]', 'page');
}

export async function createListingAction(
  input: ListingFields & { readonly categoryId: string; readonly title: string },
): Promise<FormState<ListingResult>> {
  if (!isUuid(input.categoryId)) return invalidId();
  const result = await api<{ id: string }>('/v1/me/listings', { method: 'POST', body: input });
  if (!result.ok) return failed(result.error);
  refreshListings();
  return success(undefined, { id: result.data.id });
}

export async function updateListingAction(
  id: string,
  input: ListingFields,
): Promise<FormState<ListingResult>> {
  if (!isUuid(id)) return invalidId();
  const result = await api<{ status: ListingStatus }>(`/v1/me/listings/${id}`, {
    method: 'PATCH',
    body: input,
  });
  if (!result.ok) return failed(result.error);
  refreshListings(id);
  return success(undefined, { id, status: result.data.status });
}

export async function publishListingAction(id: string): Promise<FormState<ListingResult>> {
  if (!isUuid(id)) return invalidId();
  const result = await api<{ status: ListingStatus }>(`/v1/me/listings/${id}/publish`, {
    method: 'POST',
  });
  if (!result.ok) return failed(result.error);
  refreshListings(id);
  return success(undefined, { id, status: result.data.status });
}

const TRANSITIONS = ['renew', 'deactivate', 'activate', 'sold', 'publish'] as const;
export type TransitionName = (typeof TRANSITIONS)[number] | 'delete';

/** İlanlarım listesindeki işlem düğmeleri (useActionState). */
export async function listingTransitionAction(
  id: string,
  action: TransitionName,
  _state: FormState<TransitionResult>,
  _form: FormData,
): Promise<FormState<TransitionResult>> {
  if (!isUuid(id) || !(action === 'delete' || TRANSITIONS.includes(action))) {
    return invalidId<TransitionResult>();
  }
  const result =
    action === 'delete'
      ? await api(`/v1/me/listings/${id}`, { method: 'DELETE' })
      : await api(`/v1/me/listings/${id}/${action}`, { method: 'POST' });
  if (!result.ok) {
    return { ...(await failure(result.error)), data: { quota: isQuotaError(result.error) } };
  }
  refreshListings(id);
  const t = await getTranslations('web.myListings.done');
  return success(t(action));
}

// --- Fotoğraflar --------------------------------------------------------------------------

/** İstemcide sıkıştırılmış fotoğraf: imzalı adrese yüklenir, ilana bağlanır. */
export async function uploadListingPhotoAction(
  id: string,
  form: FormData,
): Promise<FormState<{ photo: OwnPhoto }>> {
  if (!isUuid(id)) return invalidId<{ photo: OwnPhoto }>();
  const file = fileField(form, 'photo');
  if (!file) {
    const t = await getTranslations('listing.errors');
    return { status: 'error', message: t('photoTypeInvalid') };
  }
  const upload = await uploadFile(`/v1/me/listings/${id}/photos/upload-url`, file);
  if (!upload.ok) return failure(upload.error);
  const result = await api<{ photo: OwnPhoto }>(`/v1/me/listings/${id}/photos`, {
    method: 'POST',
    body: { key: upload.data.key },
  });
  if (!result.ok) return failure(result.error);
  refreshListings(id);
  return success(undefined, { photo: result.data.photo });
}

/** İşlenme durumunu yoklamak için: ilanın bütün fotoğrafları. */
export async function listingPhotosAction(id: string): Promise<readonly OwnPhoto[] | null> {
  if (!isUuid(id)) return null;
  const result = await api<{ photos: OwnPhoto[] }>(`/v1/me/listings/${id}`);
  return result.ok ? result.data.photos : null;
}

export async function reorderListingPhotosAction(
  id: string,
  ids: readonly string[],
): Promise<FormState> {
  if (!isUuid(id) || !ids.every(isUuid)) return invalidId<undefined>();
  const result = await api(`/v1/me/listings/${id}/photos/order`, {
    method: 'PUT',
    body: { ids },
  });
  if (!result.ok) return failure(result.error);
  refreshListings(id);
  return success();
}

export async function removeListingPhotoAction(id: string, photoId: string): Promise<FormState> {
  if (!isUuid(id) || !isUuid(photoId)) return invalidId<undefined>();
  const result = await api(`/v1/me/listings/${id}/photos/${photoId}`, { method: 'DELETE' });
  if (!result.ok) return failure(result.error);
  refreshListings(id);
  return success();
}

// --- Video (rakip 3b) -----------------------------------------------------------------------

/** İşlenme ve onay durumunu yoklamak için; okunamazsa null. */
export async function listingVideoAction(
  id: string,
): Promise<{ readonly video: OwnListingVideo | null } | null> {
  if (!isUuid(id)) return null;
  const result = await api<{ video: OwnListingVideo | null }>(`/v1/me/listings/${id}/video`);
  return result.ok ? result.data : null;
}

export async function removeListingVideoAction(id: string): Promise<FormState> {
  if (!isUuid(id)) return invalidId<undefined>();
  const result = await api(`/v1/me/listings/${id}/video`, { method: 'DELETE' });
  if (!result.ok) return failure(result.error);
  refreshListings(id);
  return success();
}

// --- Seçiciler (herkese açık okuma) ---------------------------------------------------------

export async function placeChildrenAction(parentId: string): Promise<readonly PlaceView[]> {
  if (!isUuid(parentId)) return [];
  const result = await api<PlaceView[]>(`/v1/places?parent=${parentId}`, { auth: false });
  return result.ok ? result.data : [];
}

export async function dependentOptionsAction(
  categoryId: string,
  key: string,
  parent: string,
): Promise<readonly OptionView[] | null> {
  if (!isUuid(categoryId) || !/^[A-Za-z][A-Za-z0-9_]{0,49}$/.test(key) || parent.length > 100) {
    return [];
  }
  const result = await api<OptionView[]>(
    `/v1/categories/${categoryId}/attributes/${key}/options?parent=${encodeURIComponent(parent)}`,
    { auth: false },
  );
  // Liste alınamadı: form "yeniden dene" gösterir (boş liste değildir).
  return result.ok ? result.data : null;
}

export async function categorySchemaAction(categoryId: string): Promise<CategorySchema | null> {
  if (!isUuid(categoryId)) return null;
  const result = await api<CategorySchema>(`/v1/categories/${categoryId}/attributes`, {
    auth: false,
  });
  return result.ok ? result.data : null;
}
