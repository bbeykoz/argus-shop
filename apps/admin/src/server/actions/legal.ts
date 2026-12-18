'use server';

import type { FormState } from '@argus/bff';
import type { LegalDocumentType, Locale } from '@argus/types';
import { revalidatePath } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import { legalFieldName, legalPublishBody } from '../../lib/legal';
import { marketFromSegment } from '../../lib/staff';
import { api } from '../api';
import { failure, success } from '../form';
import { adminPath } from '../moderation';

export interface LegalPublishTarget {
  readonly type: LegalDocumentType;
  readonly locales: readonly Locale[];
  readonly defaultLocale: Locale;
  readonly reconsentAllowed: boolean;
}

/**
 * Yeni yasal metin sürümü (ADR-0066). Yetki (ADMIN, 2FA, market) ve kurallar API'de; alan
 * hataları formdaki dil alanlarına taşınır.
 */
export async function publishLegalAction(
  segment: string,
  target: LegalPublishTarget,
  _state: FormState<{ version: string }>,
  form: FormData,
): Promise<FormState<{ version: string }>> {
  const market = marketFromSegment(segment);
  if (!market) {
    const t = await getTranslations('common.errors');
    return { status: 'error', message: t('notFound') };
  }
  const body = legalPublishBody(
    form,
    target.type,
    target.locales,
    target.defaultLocale,
    target.reconsentAllowed,
  );
  const result = await api<{ published: string }>(adminPath(market, '/legal'), {
    method: 'POST',
    body,
  });
  if (!result.ok) {
    const state = await failure<{ version: string }>(result.error);
    const fields = Object.fromEntries(
      Object.entries(state.fields ?? {}).map(([field, message]) => [
        legalFieldName(field, body),
        message,
      ]),
    );
    return { ...state, ...(Object.keys(fields).length ? { fields } : {}) };
  }
  revalidatePath('/[locale]/[market]/legal', 'layout');
  const t = await getTranslations('admin.legal');
  return success(t('published', { version: result.data.published }), {
    version: result.data.published,
  });
}
