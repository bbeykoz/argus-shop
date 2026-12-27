'use server';

import type { FormState } from '@argus/bff';
import type { Locale } from '@argus/types';
import { getTranslations } from 'next-intl/server';
import { marketFromSegment } from '../../lib/staff';
import { api } from '../api';
import { failure, success } from '../form';
import { adminPath } from '../moderation';

/** Deneme e-postası isteyen personelin kendi adresine gider; yetki API'de denetlenir. */
export async function sendNewsletterTestAction(
  segment: string,
  locale: Locale,
): Promise<FormState> {
  const t = await getTranslations('admin.newsletter');
  const market = marketFromSegment(segment);
  if (!market) return { status: 'error', message: t('invalid') };
  const result = await api(adminPath(market, '/newsletter/test'), {
    method: 'POST',
    body: { locale },
  });
  if (!result.ok) return failure(result.error);
  return success(t('testSent'));
}
