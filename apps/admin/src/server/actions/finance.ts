'use server';

import type { FormState } from '@argus/bff';
import { revalidatePath } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import { isFinanceIdOf } from '../../lib/finance';
import { marketFromSegment } from '../../lib/staff';
import { parseRejectNote } from '../../lib/users';
import { api } from '../api';
import { failure, success } from '../form';
import { adminPath } from '../moderation';

/**
 * Finans eylemleri (FINANCE, ADR-0053). Market ve kimlik istemciden gelir: burada biçim
 * denetlenir; yetki, durum geçişi ve denetim kaydı API'de.
 */
type NoteTarget = 'withdrawalReject' | 'commandResolve' | 'issueResolve';

const NOTE_PATHS: Record<NoteTarget, (id: string) => string> = {
  withdrawalReject: (id) => `/withdrawals/${id}/reject`,
  commandResolve: (id) => `/payment-commands/${id}/resolve`,
  issueResolve: (id) => `/reconciliation/issues/${id}/resolve`,
};

const PAGES: Record<NoteTarget | 'withdrawalApprove' | 'commandRetry', string> = {
  withdrawalReject: 'withdrawals',
  withdrawalApprove: 'withdrawals',
  commandResolve: 'payment-commands',
  commandRetry: 'payment-commands',
  issueResolve: 'reconciliation',
};

async function notFound(): Promise<FormState> {
  const t = await getTranslations('common.errors');
  return { status: 'error', message: t('notFound') };
}

function target(segment: string, id: string) {
  const market = marketFromSegment(segment);
  return market && isFinanceIdOf(id, market) ? market : null;
}

function refresh(page: string) {
  revalidatePath(`/[locale]/[market]/${page}`, 'page');
  revalidatePath('/[locale]/[market]/finance', 'page');
}

export async function approveWithdrawalAction(segment: string, id: string): Promise<FormState> {
  const market = target(segment, id);
  if (!market) return notFound();
  const result = await api(adminPath(market, `/withdrawals/${id}/approve`), { method: 'POST' });
  if (!result.ok) return failure(result.error);
  refresh(PAGES.withdrawalApprove);
  const t = await getTranslations('admin.finance.done');
  return success(t('withdrawalApproved'));
}

export async function retryCommandAction(segment: string, id: string): Promise<FormState> {
  const market = target(segment, id);
  if (!market) return notFound();
  const result = await api(adminPath(market, `/payment-commands/${id}/retry`), {
    method: 'POST',
  });
  if (!result.ok) return failure(result.error);
  refresh(PAGES.commandRetry);
  const t = await getTranslations('admin.finance.done');
  return success(t('commandRetried'));
}

/** Not isteyen eylemler: çekim reddi, komutu elle çözme, mutabakat farkını kapatma (10–500). */
export async function noteAction(
  kind: NoteTarget,
  segment: string,
  id: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = target(segment, id);
  if (!market) return notFound();
  const values = { note: String(form.get('note') ?? '') };
  const parsed = parseRejectNote(form);
  if (!parsed.ok) {
    const tv = await getTranslations('web.validation');
    const t = await getTranslations('admin.finance');
    return { status: 'error', message: t('invalid'), fields: { note: tv(parsed.code) }, values };
  }
  const result = await api(adminPath(market, NOTE_PATHS[kind](id)), {
    method: 'POST',
    body: { note: parsed.note },
  });
  if (!result.ok) return failure(result.error, values);
  refresh(PAGES[kind]);
  const t = await getTranslations('admin.finance.done');
  return success(t(kind));
}
