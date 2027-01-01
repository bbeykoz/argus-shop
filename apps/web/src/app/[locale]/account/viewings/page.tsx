import { Alert, buttonVariants } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Section } from '../../../../components/page-shell';
import { ViewingTicket } from '../../../../components/viewings/viewing-ticket';
import { Link } from '../../../../i18n/navigation';
import { pageContext } from '../../../../server/context';
import { requireUser } from '../../../../server/require-user';
import { loadMyViewings } from '../../../../server/viewings';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.viewings');
  return { title: t('mineTitle'), robots: { index: false } };
}

/** Gezme randevularım (ADR-0149): aldıklarım ve ilanlarıma alınanlar, yakından uzağa. */
export default async function ViewingsPage() {
  await requireUser('/account/viewings');
  const { config, locale } = await pageContext();
  if (!config.viewings.enabled) notFound();
  const [t, viewings] = await Promise.all([getTranslations('web.viewings'), loadMyViewings()]);
  return (
    <Section title={t('mineTitle')} description={t('mineDescription')}>
      {!viewings ? <Alert tone="danger">{t('failed')}</Alert> : null}
      {viewings?.items.length === 0 ? (
        <div className="flex flex-col items-start gap-3" data-testid="viewings-empty">
          <p className="text-sm text-muted-foreground">{t('empty')}</p>
          <div className="flex flex-wrap gap-2">
            <Link href="/search" className={buttonVariants({ variant: 'secondary' })}>
              {t('browse')}
            </Link>
            <Link href="/account/listings" className={buttonVariants({ variant: 'outline' })}>
              {t('openMine')}
            </Link>
          </div>
        </div>
      ) : null}
      {viewings && viewings.items.length > 0 ? (
        <ul className="flex flex-col gap-4" data-testid="viewings">
          {viewings.items.map((viewing) => (
            <li key={viewing.id}>
              <ViewingTicket
                viewing={viewing}
                slotMinutes={viewings.slotMinutes}
                locale={locale}
                timeZone={config.timeZone}
              />
            </li>
          ))}
        </ul>
      ) : null}
    </Section>
  );
}
