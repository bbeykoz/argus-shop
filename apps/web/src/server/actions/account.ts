'use server';

import { LOCALES, type Locale } from '@argus/types';
import { redirect } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { getPathname } from '../../i18n/navigation';
import { text, type FormState } from '@argus/bff';
import { api } from '../api';
import { failure, refreshPages, success } from '../form';
import { fileField, uploadFile } from '../upload';

export async function updateProfileAction(_: FormState, form: FormData): Promise<FormState> {
  const values = {
    displayName: text(form, 'displayName') ?? '',
    bio: text(form, 'bio') ?? '',
    locale: text(form, 'locale') ?? '',
  };
  const locale = (LOCALES as readonly string[]).includes(values.locale)
    ? (values.locale as Locale)
    : undefined;
  const result = await api('/v1/me/profile', {
    method: 'PATCH',
    body: {
      displayName: values.displayName,
      bio: values.bio || null,
      ...(locale ? { locale } : {}),
      // İşaretsiz kutu formda gönderilmez: yokluğu "gizle" demektir.
      showOnlineStatus: form.get('showOnlineStatus') === 'on',
    },
  });
  if (!result.ok) return failure(result.error, values);
  refreshPages();
  // Tercih edilen dil değiştiyse arayüz de o dile geçer.
  if (locale && locale !== (await getLocale())) redirect(getPathname({ href: '/account', locale }));
  const t = await getTranslations('web.profile');
  return success(t('saved'));
}

export async function uploadAvatarAction(_: FormState, form: FormData): Promise<FormState> {
  const file = fileField(form, 'avatar');
  if (!file) {
    const t = await getTranslations('web.validation');
    return { status: 'error', fields: { avatar: t('invalid_type') } };
  }
  const upload = await uploadFile('/v1/me/avatar/upload-url', file);
  if (!upload.ok) return failure(upload.error);
  const result = await api('/v1/me/avatar', { method: 'PUT', body: { key: upload.data.key } });
  if (!result.ok) return failure(result.error);
  refreshPages();
  const t = await getTranslations('web.profile');
  return success(t('avatarSaved'));
}

export async function removeAvatarAction(): Promise<void> {
  await api('/v1/me/avatar', { method: 'DELETE' });
  refreshPages();
}

export interface PhoneSent {
  readonly phone: string;
  readonly minutes: number;
}

export async function sendPhoneCodeAction(
  _: FormState<PhoneSent>,
  form: FormData,
): Promise<FormState<PhoneSent>> {
  const phone = text(form, 'phone') ?? '';
  const result = await api<{ expiresIn: number }>('/v1/me/phone', {
    method: 'POST',
    body: { phone },
  });
  if (!result.ok) return failure(result.error, { phone });
  const minutes = Math.max(1, Math.round(result.data.expiresIn / 60));
  const t = await getTranslations('web.phone');
  return success(t('sent', { phone, minutes }), { phone, minutes });
}

export async function verifyPhoneAction(_: FormState, form: FormData): Promise<FormState> {
  const result = await api('/v1/me/phone/verify', {
    method: 'POST',
    body: { code: text(form, 'code') ?? '' },
  });
  if (!result.ok) return failure(result.error);
  refreshPages();
  const t = await getTranslations('web.phone');
  return success(t('success'));
}

export async function cancelDeletionAction(): Promise<void> {
  await api('/v1/me/delete/cancel', { method: 'POST' });
  refreshPages();
}
