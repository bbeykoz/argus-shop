import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { VerifyEmail } from '../../../components/auth-forms';
import { AuthShell } from '../../../components/page-shell';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.auth.verifyEmail');
  return { title: t('title'), robots: { index: false } };
}

export default async function VerifyEmailPage() {
  const t = await getTranslations('web.auth.verifyEmail');
  return (
    <AuthShell title={t('title')}>
      <VerifyEmail />
    </AuthShell>
  );
}
