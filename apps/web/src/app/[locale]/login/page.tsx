import { getMarketConfig } from '@argus/config';
import type { Locale } from '@argus/types';
import { Alert } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { LoginForm, MfaForm } from '../../../components/auth-forms';
import { AuthBenefits } from '../../../components/auth-benefits';
import { AuthShell } from '../../../components/page-shell';
import { SocialButtons } from '../../../components/social/social-buttons';
import { SocialLinkForm } from '../../../components/social/social-steps';
import { serverEnv } from '../../../env';
import { getPathname } from '../../../i18n/navigation';
import { SOCIAL_LABELS } from '../../../lib/social-cookie';
import { safeNext } from '@argus/bff';
import { pageContext } from '../../../server/context';
import { currentUser, mfaChallenge } from '../../../server/session';
import { socialTicket } from '../../../server/social';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.auth.login');
  return { title: t('title') };
}

export default async function LoginPage({ params, searchParams }: PageProps<'/[locale]/login'>) {
  const { locale } = await params;
  const query = await searchParams;
  const next = safeNext(query.next, '') || undefined;
  if (await currentUser()) {
    redirect(next ?? getPathname({ href: '/account', locale: locale as Locale }));
  }

  if (query.step === 'mfa' && (await mfaChallenge())) {
    const t = await getTranslations('web.auth.mfa');
    return (
      <AuthShell panel={<AuthBenefits />} title={t('title')} subtitle={t('body')}>
        <MfaForm next={next} />
      </AuthShell>
    );
  }

  const pending = query.step === 'social' ? await socialTicket() : undefined;
  if (pending?.step === 'link') {
    const t = await getTranslations('web.auth.social.link');
    return (
      <AuthShell
        panel={<AuthBenefits />}
        title={t('title')}
        subtitle={t('body', { email: pending.email, provider: SOCIAL_LABELS[pending.provider] })}
      >
        <SocialLinkForm provider={pending.provider} hasPassword={pending.hasPassword} />
      </AuthShell>
    );
  }

  const t = await getTranslations('web.auth.login');
  const tPrivacy = await getTranslations('web.privacy');
  const { date, market } = await pageContext();
  // Hesap silme talebinden sonra gelinir: yalnızca tarih biçimi kabul edilir.
  const deleted =
    typeof query.deleted === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(query.deleted)
      ? query.deleted
      : undefined;
  return (
    <AuthShell panel={<AuthBenefits />} title={t('title')}>
      {deleted ? (
        <Alert tone="success">{tPrivacy('deleteScheduled', { date: date(deleted) })}</Alert>
      ) : null}
      <SocialButtons
        providers={getMarketConfig(market).socialLogin.providers}
        {...(next ? { next } : {})}
      />
      <LoginForm next={next} shortName={serverEnv().trialLoginDomain !== null} />
    </AuthShell>
  );
}
