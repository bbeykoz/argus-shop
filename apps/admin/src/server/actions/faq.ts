'use server';

import type { FormState } from '@argus/bff';
import type { FaqTopic } from '@argus/config';
import type { Locale, Market } from '@argus/types';
import { revalidatePath } from 'next/cache';
import { getLocale, getTranslations } from 'next-intl/server';
import { redirect } from '../../i18n/navigation';
import { faqBody, faqFieldName } from '../../lib/faq';
import { marketFromSegment, marketSegment } from '../../lib/staff';
import { api } from '../api';
import { failure, success } from '../form';
import { adminPath } from '../moderation';

/** Sık sorulan soru eylemleri (ADR-0153). Yetki (ADMIN, 2FA, market) ve kurallar API'de. */
const refresh = () => revalidatePath('/[locale]/[market]/faq', 'layout');

async function notFound(): Promise<FormState> {
  const t = await getTranslations('common.errors');
  return { status: 'error', message: t('notFound') };
}

async function backToList(market: Market): Promise<FormState> {
  return redirect({
    href: `/${marketSegment(market)}/faq`,
    locale: (await getLocale()) as Locale,
  });
}

/** `ref` yoksa yeni soru eklenir ve listeye dönülür. */
export async function saveFaqAction(
  segment: string,
  ref: string | null,
  locales: readonly Locale[],
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = marketFromSegment(segment);
  if (!market) return notFound();
  const body = faqBody(form, locales);
  const path = ref === null ? '/faq/items' : `/faq/items/${encodeURIComponent(ref)}`;
  const result = await api(adminPath(market, path), {
    method: ref === null ? 'POST' : 'PUT',
    body,
  });
  if (!result.ok) {
    const state = await failure(result.error);
    const fields = Object.fromEntries(
      Object.entries(state.fields ?? {}).map(([field, message]) => [
        faqFieldName(field, body),
        message,
      ]),
    );
    return { ...state, ...(Object.keys(fields).length ? { fields } : {}) };
  }
  refresh();
  if (ref === null) return backToList(market);
  const t = await getTranslations('admin.faq');
  return success(t('saved'));
}

/** Eklenen soruyu siler, hazır soruyu ilk hâline döndürür. */
export async function removeFaqAction(segment: string, ref: string): Promise<FormState> {
  const market = marketFromSegment(segment);
  if (!market) return notFound();
  const result = await api(adminPath(market, `/faq/items/${encodeURIComponent(ref)}`), {
    method: 'DELETE',
  });
  if (!result.ok) return failure(result.error);
  refresh();
  return backToList(market);
}

/** Başlığın yeni sırası. Liste bu arada değiştiyse sayfa güncel hâliyle yeniden çizilir. */
export async function orderFaqAction(
  segment: string,
  topic: FaqTopic,
  refs: readonly string[],
): Promise<void> {
  const market = marketFromSegment(segment);
  if (!market) return;
  await api(adminPath(market, '/faq/order'), { method: 'PUT', body: { topic, refs } });
  refresh();
}
