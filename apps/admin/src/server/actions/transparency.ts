'use server';

import type { FormState } from '@argus/bff';
import { getLocale, getTranslations } from 'next-intl/server';
import { isDay, type TransparencyExport } from '../../lib/transparency';
import { marketFromSegment } from '../../lib/staff';
import { api } from '../api';
import { failure, success } from '../form';
import { adminPath } from '../moderation';

/**
 * Şeffaflık raporunun xlsx dışa aktarımı (ADR-0065). Dosya küçük: API base64 döner, tarayıcı
 * indirir. Sayfa başlıkları görevlinin arayüz dilinde; dışa aktarım API'de denetlenir.
 */
export async function exportTransparencyAction(
  segment: string,
  from: string,
  to: string,
): Promise<FormState<TransparencyExport>> {
  const market = marketFromSegment(segment);
  if (!market || !isDay(from) || !isDay(to)) {
    const t = await getTranslations('common.errors');
    return { status: 'error', message: t('notFound') };
  }
  const result = await api<TransparencyExport>(adminPath(market, '/transparency/export'), {
    method: 'POST',
    body: { from, to, locale: await getLocale() },
  });
  if (!result.ok) return failure(result.error);
  return success(undefined, result.data);
}
