import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ResetPasswordForm } from '../../../components/auth-forms';
import { AuthBenefits } from '../../../components/auth-benefits';
import { AuthShell } from '../../../components/page-shell';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.auth.reset');
  return { title: t('title'), robots: { index: false } };
}

export default async function ResetPasswordPage() {
  const t = await getTranslations('web.auth.reset');
  return (
    <AuthShell panel={<AuthBenefits />} title={t('title')}>
      <ResetPasswordForm />
    </AuthShell>
  );
}
