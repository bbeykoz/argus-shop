'use server';

import { text, type FormState } from '@argus/bff';
import type { Locale } from '@argus/types';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { serverEnv } from '../../env';
import { getPathname } from '../../i18n/navigation';
import { actAsCookie } from '../../lib/act-as-cookie';
import {
  ACT_AS,
  isStoreMethod,
  looksLikeInviteCode,
  parsePlanChoice,
  type StoreInvite,
  type StorePurchaseResult,
  STORE_IMAGES,
  type StoreImage,
  followPath,
  type FollowTarget,
} from '../../lib/stores';
import { api } from '../api';
import { failure, refreshPages, success } from '../form';
import { fileField, uploadFile } from '../upload';

const KEY = /^[A-Za-z0-9_-]{8,120}$/;
const PUBLIC_ID = /^[a-z]{2}_[0-9a-f-]{36}$/;

async function storePath(query = ''): Promise<string> {
  const locale = (await getLocale()) as Locale;
  return `${getPathname({ href: '/account/store', locale })}${query}`;
}

/** Vitrin: adres, ad, tanıtım, şehir (Faz 8f). */
export async function saveStoreAction(_: FormState, form: FormData): Promise<FormState> {
  const values = {
    slug: (text(form, 'slug') ?? '').toLowerCase(),
    name: text(form, 'name') ?? '',
    about: text(form, 'about') ?? '',
    city: text(form, 'city') ?? '',
  };
  const result = await api('/v1/me/store', {
    method: 'PUT',
    body: { ...values, about: values.about || null, city: values.city || null },
  });
  if (!result.ok) return failure(result.error, values);
  refreshPages();
  const t = await getTranslations('web.store');
  return success(t('saved'));
}

/** Logo veya kapak görseli: imzalı adrese yükleme, sonra kayıt. */
export async function uploadStoreImageAction(
  image: StoreImage,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  if (!STORE_IMAGES.includes(image)) return invalid();
  const file = fileField(form, 'image');
  if (!file) {
    const t = await getTranslations('web.validation');
    return { status: 'error', fields: { image: t('invalid_type') } };
  }
  const upload = await uploadFile(`/v1/me/store/${image}/upload-url`, file);
  if (!upload.ok) return failure(upload.error);
  const result = await api(`/v1/me/store/${image}`, {
    method: 'PUT',
    body: { key: upload.data.key },
  });
  if (!result.ok) return failure(result.error);
  refreshPages();
  const t = await getTranslations('web.store');
  return success(t('imageSaved'));
}

export async function removeStoreImageAction(image: StoreImage): Promise<void> {
  if (!STORE_IMAGES.includes(image)) return;
  await api(`/v1/me/store/${image}`, { method: 'DELETE' });
  refreshPages();
}

/**
 * Abonelik alımı (`Idempotency-Key` sayfa açılırken üretilir). Kartla ödemede ödeme kuruluşunun
 * sayfasına, cüzdanla ödemede sonuçla Mağazam'a dönülür.
 */
export async function purchaseStoreAction(_: FormState, form: FormData): Promise<FormState> {
  const key = String(form.get('idempotencyKey') ?? '');
  const choice = parsePlanChoice(form.get('choice'));
  const method = form.get('method');
  const expectedPriceMinor = Number(form.get('expectedPriceMinor'));
  if (!KEY.test(key) || !choice || !isStoreMethod(method) || !(expectedPriceMinor > 0)) {
    return invalid();
  }
  const result = await api<StorePurchaseResult>('/v1/me/store/subscriptions', {
    method: 'POST',
    body: { ...choice, method, expectedPriceMinor },
    headers: { 'Idempotency-Key': key },
  });
  if (!result.ok) {
    if (result.error.status === 409) refreshPages();
    return failure(result.error);
  }
  if (result.data.redirectUrl) redirect(result.data.redirectUrl);
  refreshPages();
  redirect(await storePath(`?subscribed=${result.data.purchase.status.toLowerCase()}`));
}

export async function setAutoRenewAction(plan: string, autoRenew: boolean): Promise<void> {
  if (!/^[a-z][a-zA-Z]{1,39}$/.test(plan)) return;
  await api(`/v1/me/store/subscriptions/${plan}`, { method: 'PATCH', body: { autoRenew } });
  refreshPages();
}

/** Çalışan davet kodu: kod yalnızca bu yanıtta görünür. */
export async function createInviteAction(
  _: FormState<StoreInvite>,
): Promise<FormState<StoreInvite>> {
  const result = await api<StoreInvite>('/v1/me/store/team/invites', { method: 'POST' });
  if (!result.ok) return failure(result.error);
  refreshPages();
  const t = await getTranslations('web.store.team');
  return success(t('inviteCreated'), result.data);
}

export async function revokeInviteAction(id: string): Promise<void> {
  if (!PUBLIC_ID.test(id)) return;
  await api(`/v1/me/store/team/invites/${id}`, { method: 'DELETE' });
  refreshPages();
}

export async function removeMemberAction(id: string): Promise<void> {
  if (!PUBLIC_ID.test(id)) return;
  await api(`/v1/me/store/team/members/${id}`, { method: 'DELETE' });
  refreshPages();
}

/** Çalışan: davet koduyla mağazaya katılır. */
export async function joinStoreAction(_: FormState, form: FormData): Promise<FormState> {
  const code = (text(form, 'code') ?? '').trim();
  if (!looksLikeInviteCode(code)) {
    const t = await getTranslations('web.store.memberships');
    return { status: 'error', fields: { code: t('codeInvalid') }, values: { code } };
  }
  const result = await api('/v1/me/store-memberships/join', { method: 'POST', body: { code } });
  if (!result.ok) return failure(result.error, { code });
  refreshPages();
  const t = await getTranslations('web.store.memberships');
  return success(t('joined'));
}

export async function leaveStoreAction(owner: string): Promise<void> {
  if (!ACT_AS.test(owner)) return;
  await api(`/v1/me/store-memberships/${owner}`, { method: 'DELETE' });
  await setActAs(null);
  refreshPages();
}

/** Mağaza adına çalışmaya başlar; İlanlarım'a gider. */
export async function actAsStoreAction(owner: string): Promise<void> {
  if (!ACT_AS.test(owner)) return;
  await setActAs(owner);
  refreshPages();
  const locale = (await getLocale()) as Locale;
  redirect(getPathname({ href: '/account/listings', locale }));
}

/** Kendi hesabına döner. */
export async function stopActingAction(): Promise<void> {
  await setActAs(null);
  refreshPages();
  redirect(await storePath());
}

async function setActAs(owner: string | null) {
  const cookie = actAsCookie(serverEnv().cookieSecure, owner);
  (await cookies()).set(cookie.name, cookie.value, cookie.options);
}

async function invalid(): Promise<FormState> {
  const t = await getTranslations('web');
  return { status: 'error', message: t('validation.invalid_value') };
}

/**
 * Mağazayı ya da satıcıyı takip et veya bırak (giydirme d1, ADR-0133). Sayfa yeniden çizilmez: düğme sonucu kendisi
 * gösterir, sayı bir sonraki açılışta sunucudan gelir.
 */
export async function followAction(target: FollowTarget, follow: boolean): Promise<FormState> {
  const path = followPath(target);
  if (!path) return invalid();
  const result = await api(path, { method: follow ? 'PUT' : 'DELETE' });
  return result.ok ? { status: 'success' } : failure(result.error);
}
