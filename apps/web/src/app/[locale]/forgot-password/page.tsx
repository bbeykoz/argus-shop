import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ForgotPasswordForm } from '../../../components/auth-forms';
import { AuthBenefits } from '../../../components/auth-benefits';
import { AuthShell } from '../../../components/page-shell';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.auth.forgot');
  return { title: t('title') };
}

export default async function ForgotPasswordPage() {
  const t = await getTranslations('web.auth.forgot');
  return (
    <AuthShell panel={<AuthBenefits />} title={t('title')} subtitle={t('body')}>
      <ForgotPasswordForm />
    </AuthShell>
  );
}
