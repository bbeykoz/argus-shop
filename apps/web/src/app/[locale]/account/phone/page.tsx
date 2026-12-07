import { Alert } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { PhoneForms } from '../../../../components/account-forms';
import { Section } from '../../../../components/page-shell';
import { requireUser } from '../../../../server/require-user';

export default async function PhonePage() {
  const me = await requireUser('/account/phone');
  const t = await getTranslations('web.phone');
  return (
    <Section title={t('title')} description={t('body')}>
      {me.phoneVerified && me.phone ? (
        <Alert tone="success" role="status" data-testid="phone-verified">
          {t('current', { phone: me.phone })}
        </Alert>
      ) : null}
      {me.phoneVerified ? (
        <details className="flex flex-col gap-4">
          <summary className="cursor-pointer text-sm font-medium text-primary">
            {t('change')}
          </summary>
          <div className="pt-4">
            <PhoneForms />
          </div>
        </details>
      ) : (
        <PhoneForms />
      )}
    </Section>
  );
}
