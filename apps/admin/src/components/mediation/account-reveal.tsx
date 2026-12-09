'use client';

import { IDLE, type FormState } from '@argus/bff';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import type { AccountDetails } from '../../lib/mediation';
import { revealAccountAction } from '../../server/actions/mediation';
import { FormAlert, SubmitButton } from '../form-parts';

const FIELDS = ['login', 'password', 'email', 'emailPassword', 'notes'] as const;

/**
 * Satıcının ilettiği hesap bilgileri. Düğmeye basılınca API'den okunur (gösterim kaydedilir);
 * bilgiler sayfada saklanmaz, yenilenince gizlenir.
 */
export function AccountReveal({
  market,
  orderId,
}: {
  readonly market: string;
  readonly orderId: string;
}) {
  const t = useTranslations('admin.mediation.account');
  const [state, action] = useActionState<FormState<AccountDetails>>(
    revealAccountAction.bind(null, market, orderId),
    IDLE,
  );
  const account = state.status === 'success' ? state.data : undefined;
  return (
    <div className="flex flex-col gap-3" data-testid="mediation-account">
      <form action={action}>
        <SubmitButton variant="outline">{account ? t('again') : t('show')}</SubmitButton>
      </form>
      <p className="text-xs text-muted-foreground">{t('notice')}</p>
      <FormAlert state={state.status === 'error' ? state : IDLE} />
      {account ? (
        <dl className="grid gap-1 text-sm">
          {FIELDS.map((field) =>
            account[field] ? (
              <div key={field} className="flex flex-col">
                <dt className="text-muted-foreground">{t(`fields.${field}`)}</dt>
                <dd
                  className="whitespace-pre-wrap break-all font-mono"
                  data-testid={`account-${field}`}
                >
                  {account[field]}
                </dd>
              </div>
            ) : null,
          )}
        </dl>
      ) : null}
    </div>
  );
}
