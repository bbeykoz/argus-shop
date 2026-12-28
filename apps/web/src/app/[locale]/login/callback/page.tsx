import { Alert, buttonVariants } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AuthShell } from '../../../../components/page-shell';
import { SocialCallback } from '../../../../components/social/social-steps';
import { Link } from '../../../../i18n/navigation';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.auth.social.callback');
  // Adresteki tek kullanımlık kod başka siteye başvuru adresiyle gitmesin.
  return { title: t('title'), robots: { index: false, follow: false }, referrer: 'no-referrer' };
}

/** Google / Apple'dan dönüş (rakip 3a, ADR-0121). */
export default async function SocialCallbackPage({
  searchParams,
}: PageProps<'/[locale]/login/callback'>) {
  const t = await getTranslations('web.auth.social.callback');
  const { code, state, error } = await searchParams;
  return (
    <AuthShell title={t('title')}>
      {typeof code === 'string' && typeof state === 'string' && !error ? (
        <SocialCallback code={code} state={state} />
      ) : (
        <div className="flex flex-col gap-4" data-testid="social-cancelled">
          <Alert tone="info">{t('cancelled')}</Alert>
          <Link href="/login" className={buttonVariants()}>
            {t('back')}
          </Link>
        </div>
      )}
    </AuthShell>
  );
}
