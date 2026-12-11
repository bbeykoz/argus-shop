'use server';

import { DSA_NOTICE_REASONS } from '@argus/config';
import { getTranslations } from 'next-intl/server';
import type { FormState } from '@argus/bff';
import { listingIdFromInput } from '../../lib/dsa';
import { api } from '../api';
import { failure, success } from '../form';

/**
 * Girişsiz yasa dışı içerik bildirimi (DSA md. 16, Faz 7h; API ADR-0048). Bildirim e-postadaki
 * bağlantıyla doğrulanınca moderatör kuyruğuna girer. Oturum bilgisi gönderilmez.
 */

const text = (form: FormData, name: string) => String(form.get(name) ?? '').trim();

export async function submitDsaNoticeAction(_: FormState, form: FormData): Promise<FormState> {
  const values = {
    listing: text(form, 'listing'),
    reason: text(form, 'reason'),
    explanation: text(form, 'explanation'),
    name: text(form, 'name'),
    email: text(form, 'email'),
  };
  const listingId = listingIdFromInput(values.listing);
  if (!listingId) {
    const t = await getTranslations('web.dsa.form');
    return { status: 'error', fields: { listing: t('listingInvalid') }, values };
  }
  const reason = (DSA_NOTICE_REASONS as readonly string[]).includes(values.reason)
    ? values.reason
    : '';
  const result = await api('/v1/dsa/notices', {
    method: 'POST',
    auth: false,
    body: {
      listingId,
      reason,
      explanation: values.explanation,
      ...(values.name ? { name: values.name } : {}),
      email: values.email,
      goodFaith: form.get('goodFaith') === 'on',
    },
  });
  if (!result.ok) {
    const state = await failure(result.error, values);
    const fields = state.fields;
    // API alanı `listingId`; formda `listing`.
    return fields?.listingId
      ? { ...state, fields: { ...fields, listing: fields.listingId } }
      : state;
  }
  const t = await getTranslations('web.dsa.form');
  return success(t('sent'));
}

/** E-postadaki bağlantının token'ı: bildirim doğrulanır ve kuyruğa girer. */
export async function confirmDsaNoticeAction(token: string): Promise<FormState> {
  if (!/^[\w.~-]{10,200}$/.test(token)) {
    const t = await getTranslations('dsa.errors');
    return { status: 'error', message: t('invalidLink') };
  }
  const result = await api('/v1/dsa/notices/confirm', {
    method: 'POST',
    auth: false,
    body: { token },
  });
  if (!result.ok) return failure(result.error);
  const t = await getTranslations('web.dsa.confirm');
  return success(t('done'));
}
