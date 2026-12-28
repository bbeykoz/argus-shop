import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { NewsletterUnsubscribe } from '../../../../components/newsletter-unsubscribe';
import { AuthShell } from '../../../../components/page-shell';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.newsletter');
  return { title: t('title'), robots: { index: false } };
}

/** Bültenden çıkış sayfası (rakip 3a, ADR-0122). */
export default async function NewsletterUnsubscribePage() {
  const t = await getTranslations('web.newsletter');
  return (
    <AuthShell title={t('title')}>
      <NewsletterUnsubscribe />
    </AuthShell>
  );
}
