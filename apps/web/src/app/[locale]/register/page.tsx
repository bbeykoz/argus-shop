import { formatMoney } from '@argus/i18n';
import { Alert } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { RegisterForm } from '../../../components/auth-forms';
import { AuthBenefits } from '../../../components/auth-benefits';
import { AuthShell } from '../../../components/page-shell';
import { getPathname } from '../../../i18n/navigation';
import { loadInvite } from '../../../server/invites';
import { currentUser } from '../../../server/session';
import type { Locale } from '@argus/types';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.auth.register');
  return { title: t('title') };
}

export default async function RegisterPage({
  params,
  searchParams,
}: PageProps<'/[locale]/register'>) {
  const { locale } = await params;
  if (await currentUser()) redirect(getPathname({ href: '/account', locale: locale as Locale }));
  const t = await getTranslations('web.auth.register');
  const invite = await loadInvite((await searchParams).invite);
  return (
    <AuthShell panel={<AuthBenefits />} title={t('title')} subtitle={t('subtitle')}>
      {invite ? (
        <Alert tone="success" data-testid="register-invite">
          {t('invited', {
            name: invite.inviter,
            amount: formatMoney(invite.reward, locale as Locale, { trimZeros: true }),
          })}
        </Alert>
      ) : null}
      <RegisterForm {...(invite ? { inviteCode: invite.code } : {})} />
    </AuthShell>
  );
}
