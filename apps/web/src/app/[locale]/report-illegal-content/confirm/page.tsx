import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { DsaConfirm } from '../../../../components/dsa-forms';
import { AuthShell } from '../../../../components/page-shell';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.dsa.confirm');
  return { title: t('title'), robots: { index: false } };
}

/** DSA bildiriminin e-posta doğrulaması (Faz 7h): token adres parçasında gelir. */
export default async function DsaConfirmPage() {
  const t = await getTranslations('web.dsa.confirm');
  return (
    <AuthShell title={t('title')}>
      <DsaConfirm />
    </AuthShell>
  );
}
