import { Badge, buttonVariants, cn } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Section } from '../../../../components/page-shell';
import { Link } from '../../../../i18n/navigation';
import { pageParam, statusTone, ticketListView } from '../../../../lib/support';
import { pageContext } from '../../../../server/context';
import { requireUser } from '../../../../server/require-user';
import { loadTickets } from '../../../../server/support';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.support');
  return { title: t('title'), robots: { index: false } };
}

const VIEWS = ['open', 'closed'] as const;

/** Destek talepleri (Faz 8j, ADR-0062): açık ve kapanan talepler, yeni talep. */
export default async function SupportPage({
  searchParams,
}: PageProps<'/[locale]/account/support'>) {
  await requireUser('/account/support');
  const query = await searchParams;
  const view = ticketListView(query.view);
  const page = pageParam(query.page);
  const t = await getTranslations('web.support');
  const ts = await getTranslations('support');
  const { dateTime } = await pageContext();
  const data = await loadTickets(view, page);

  return (
    <Section title={t('title')} description={t('description')}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="flex gap-1" aria-label={t('views.label')}>
          {VIEWS.map((item) => (
            <Link
              key={item}
              href={{ pathname: '/account/support', query: { view: item } }}
              aria-current={item === view ? 'page' : undefined}
              className={cn(
                'rounded-md px-3 py-1.5 text-sm font-medium',
                item === view ? 'bg-primary text-primary-foreground' : 'hover:bg-muted',
              )}
            >
              {t(`views.${item}`)}
            </Link>
          ))}
        </nav>
        <Link
          href="/account/support/new"
          className={buttonVariants({ size: 'sm' })}
          data-testid="support-new"
        >
          {t('new')}
        </Link>
      </div>
      {!data || data.items.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="support-empty">
          {t(`empty.${view}`)}
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-border" data-testid="support-tickets">
          {data.items.map((ticket) => (
            <li key={ticket.id} className="flex flex-col gap-1 py-3" data-testid="support-ticket">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={statusTone(ticket.status)}>{ts(`statuses.${ticket.status}`)}</Badge>
                <Link
                  href={{ pathname: '/account/support/[id]', params: { id: ticket.id } }}
                  className="truncate font-semibold text-primary hover:underline"
                >
                  {ticket.subject}
                </Link>
              </div>
              <p className="text-xs text-muted-foreground">
                {[
                  ticket.reference,
                  ts(`categories.${ticket.category}`),
                  t('updated', { date: dateTime(ticket.updatedAt) }),
                ].join(' · ')}
              </p>
            </li>
          ))}
        </ul>
      )}
      {data?.nextPage || page > 0 ? (
        <nav className="flex gap-3 text-sm" aria-label={t('pages')}>
          {page > 0 ? (
            <Link
              href={{ pathname: '/account/support', query: { view, page: String(page - 1) } }}
              className="text-primary hover:underline"
            >
              {t('previous')}
            </Link>
          ) : null}
          {data?.nextPage ? (
            <Link
              href={{ pathname: '/account/support', query: { view, page: String(data.nextPage) } }}
              className="text-primary hover:underline"
            >
              {t('next')}
            </Link>
          ) : null}
        </nav>
      ) : null}
    </Section>
  );
}
