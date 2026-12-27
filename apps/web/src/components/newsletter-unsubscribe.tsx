'use client';

import { IDLE, type FormState } from '@argus/bff';
import { Alert, buttonVariants } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { Link } from '../i18n/navigation';
import { unsubscribeAction } from '../server/actions/newsletter';
import { useFragmentToken } from './auth-forms';
import { FormAlert, SubmitButton } from './form-parts';

/**
 * Tek düğmeli çıkış. Sayfa açılınca kendiliğinden çıkarmaz: e-posta tarayıcıları bağlantıları
 * önceden açar.
 */
export function NewsletterUnsubscribe() {
  const t = useTranslations('web.newsletter');
  const token = useFragmentToken();
  const [state, run] = useActionState<FormState>(() => unsubscribeAction(token ?? ''), IDLE);
  if (token === null) return <Alert tone="danger">{t('missing')}</Alert>;
  if (state.status === 'success') {
    return (
      <div className="flex flex-col items-start gap-4" data-testid="newsletter-done">
        <FormAlert state={state} />
        <Link href="/" className={buttonVariants({ variant: 'outline' })}>
          {t('home')}
        </Link>
      </div>
    );
  }
  return (
    <form action={run} className="flex flex-col gap-4" data-testid="newsletter-unsubscribe">
      <p className="text-sm text-muted-foreground">{t('body')}</p>
      <FormAlert state={state} />
      <SubmitButton disabled={!token}>{t('submit')}</SubmitButton>
    </form>
  );
}
