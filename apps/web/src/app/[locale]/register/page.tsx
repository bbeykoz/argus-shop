import { getMarketConfig } from '@argus/config';
import { formatMoney } from '@argus/i18n';
import { Alert } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { RegisterForm } from '../../../components/auth-forms';
import { AuthBenefits } from '../../../components/auth-benefits';
import { AuthShell } from '../../../components/page-shell';
import { SocialButtons } from '../../../components/social/social-buttons';
import { SocialRegisterForm } from '../../../components/social/social-steps';
import { getPathname } from '../../../i18n/navigation';
import { SOCIAL_LABELS } from '../../../lib/social-cookie';
import { pageContext } from '../../../server/context';
import { loadInvite } from '../../../server/invites';
import { currentUser } from '../../../server/session';
import { socialTicket } from '../../../server/social';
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
  const query = await searchParams;
  const pending = query.step === 'social' ? await socialTicket() : undefined;
  if (pending?.step === 'signup') {
    const t = await getTranslations('web.auth.social.signup');
    return (
      <AuthShell
        panel={<AuthBenefits />}
        title={t('title')}
        subtitle={t('body', { email: pending.email, provider: SOCIAL_LABELS[pending.provider] })}
      >
        <SocialRegisterForm name={pending.name} />
      </AuthShell>
    );
  }
  const t = await getTranslations('web.auth.register');
  const [invite, { market }] = await Promise.all([loadInvite(query.invite), pageContext()]);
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
      <SocialButtons
        providers={getMarketConfig(market).socialLogin.providers}
        {...(invite ? { inviteCode: invite.code } : {})}
      />
      <RegisterForm {...(invite ? { inviteCode: invite.code } : {})} />
    </AuthShell>
  );
}
