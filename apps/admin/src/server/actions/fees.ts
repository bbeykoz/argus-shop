'use server';

import type { FormState } from '@argus/bff';
import { revalidatePath } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import { parseFeeForm } from '../../lib/fees';
import { marketFromSegment } from '../../lib/staff';
import { api } from '../api';
import { failure, success } from '../form';
import { adminPath } from '../moderation';

/**
 * Komisyon istisnası eylemleri. Biçim burada, yetki API'de (StaffGuard: ADMIN, 2FA, market)
 * denetlenir; değerler API'de şemayla ve tutarlılıkla yeniden doğrulanır.
 */

export interface FeeTarget {
  readonly categoryKey: string | null;
  readonly mediated: boolean;
}

function formValues(form: FormData): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [key, value] of form.entries()) if (typeof value === 'string') values[key] = value;
  return values;
}

async function invalidMarket(): Promise<FormState> {
  const t = await getTranslations('admin.fees');
  return { status: 'error', message: t('invalid') };
}

function refresh() {
  revalidatePath('/[locale]/[market]/fees', 'page');
}

/** `target` yoksa (yeni istisna) kategori anahtarı ve aracılık formdan gelir. */
export async function saveFeeAction(
  segment: string,
  target: FeeTarget | null,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = marketFromSegment(segment);
  if (!market) return invalidMarket();
  const values = formValues(form);
  const parsed = parseFeeForm(form);
  if (!parsed.ok) {
    const t = await getTranslations('web.validation');
    const fields = Object.fromEntries(
      Object.entries(parsed.fields).map(([field, code]) => [field, t(code)]),
    );
    const tf = await getTranslations('admin.fees');
    return { status: 'error', message: tf('invalid'), fields, values };
  }
  const key = target ?? {
    categoryKey: String(form.get('categoryKey') ?? '').trim(),
    mediated: form.get('mediated') === 'on',
  };
  const result = await api(adminPath(market, '/fees'), {
    method: 'PUT',
    body: { ...key, rule: parsed.rule },
  });
  if (!result.ok) return failure(result.error, values);
  refresh();
  const t = await getTranslations('admin.fees');
  return success(t('saved'));
}

export async function removeFeeAction(segment: string, target: FeeTarget): Promise<FormState> {
  const market = marketFromSegment(segment);
  if (!market) return invalidMarket();
  const query = new URLSearchParams({
    categoryKey: target.categoryKey ?? '',
    mediated: String(target.mediated),
  });
  const result = await api(adminPath(market, `/fees?${query.toString()}`), { method: 'DELETE' });
  if (!result.ok) return failure(result.error);
  refresh();
  const t = await getTranslations('admin.fees');
  return success(t('removed'));
}
