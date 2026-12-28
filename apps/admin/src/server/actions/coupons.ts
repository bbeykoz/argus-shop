'use server';

import type { FormState } from '@argus/bff';
import { getMarketConfig } from '@argus/config';
import type { Locale } from '@argus/types';
import { revalidatePath } from 'next/cache';
import { getLocale, getTranslations } from 'next-intl/server';
import { parseCouponForm } from '../../lib/coupons';
import { marketFromSegment } from '../../lib/staff';
import { api } from '../api';
import { failure, success } from '../form';
import { adminPath } from '../moderation';

/** Kupon eylemleri. Biçim burada, yetki ve kurallar API'de (FINANCE, 2FA, market) denetlenir. */
const refresh = () => revalidatePath('/[locale]/[market]/coupons', 'page');

export async function createCouponAction(
  segment: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const t = await getTranslations('admin.coupons.form');
  const market = marketFromSegment(segment);
  if (!market) return { status: 'error', message: t('invalid') };
  const values: Record<string, string> = {};
  for (const [key, value] of form.entries()) if (typeof value === 'string') values[key] = value;
  const locale = (await getLocale()) as Locale;
  const parsed = parseCouponForm(form, getMarketConfig(market).currency, locale);
  if (!parsed.ok) {
    const fields = Object.fromEntries(
      Object.entries(parsed.fields).map(([field, code]) => [field, t(`errors.${code}`)]),
    );
    return { status: 'error', message: t('invalid'), fields, values };
  }
  const result = await api(adminPath(market, '/coupons'), { method: 'POST', body: parsed.body });
  if (!result.ok) return failure(result.error, values);
  refresh();
  return success(t('created'));
}

export async function disableCouponAction(segment: string, id: string): Promise<FormState> {
  const t = await getTranslations('admin.coupons');
  const market = marketFromSegment(segment);
  if (!market) return { status: 'error', message: t('form.invalid') };
  const result = await api(adminPath(market, `/coupons/${encodeURIComponent(id)}/disable`), {
    method: 'POST',
  });
  if (!result.ok) return failure(result.error);
  refresh();
  return success(t('disabled'));
}
