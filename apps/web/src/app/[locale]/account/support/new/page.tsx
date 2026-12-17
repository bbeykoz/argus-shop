import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Section } from '../../../../../components/page-shell';
import { NewTicketForm } from '../../../../../components/support/new-ticket-form';
import { Link } from '../../../../../i18n/navigation';
import { PUBLIC_ID } from '../../../../../lib/orders';
import { categoryParam } from '../../../../../lib/support';
import { pageContext } from '../../../../../server/context';
import { requireUser } from '../../../../../server/require-user';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.support.form');
  return { title: t('title'), robots: { index: false } };
}

/**
 * Yeni destek talebi. Sipariş sayfasından gelince sipariş bağlı gelir (`?order=`), ilan
 * sayfasından gelince ilan (`?listing=`); bağın sahipliğini API denetler.
 */
export default async function NewTicketPage({
  searchParams,
}: PageProps<'/[locale]/account/support/new'>) {
  await requireUser('/account/support/new');
  const query = await searchParams;
  const t = await getTranslations('web.support');
  const { config } = await pageContext();
  const order = typeof query.order === 'string' && PUBLIC_ID.test(query.order) ? query.order : null;
  const listing =
    typeof query.listing === 'string' && PUBLIC_ID.test(query.listing) ? query.listing : null;
  const link = order
    ? ({ kind: 'order', id: order } as const)
    : listing
      ? ({ kind: 'listing', id: listing } as const)
      : null;
  const support = config.support;

  return (
    <Section title={t('form.title')} description={t('form.description')}>
      {link ? (
        <p className="text-sm text-muted-foreground" data-testid="support-link">
          {t(`form.linked.${link.kind}`)}
        </p>
      ) : null}
      {support.enabled ? (
        <NewTicketForm
          categories={support.categories}
          category={
            categoryParam(query.category) ?? (order ? 'ORDER' : listing ? 'LISTING' : undefined)
          }
          link={link}
          limits={support.attachments}
          subjectMax={support.subjectMax}
          messageMax={support.messageMax}
        />
      ) : (
        <p className="text-sm text-muted-foreground">{t('disabled')}</p>
      )}
      <Link href="/account/support" className="text-sm text-primary hover:underline">
        {t('back')}
      </Link>
    </Section>
  );
}
