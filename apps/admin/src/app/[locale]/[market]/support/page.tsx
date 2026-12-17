import { Alert, Badge, Card, cn } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { NoAccess } from '../../../../components/shell';
import { Link } from '../../../../i18n/navigation';
import {
  DESK_VIEWS,
  deskCategory,
  deskQuery,
  deskView,
  priorityTone,
  SUPPORT_CATEGORIES,
} from '../../../../lib/support';
import { marketSegment } from '../../../../lib/staff';
import { formatters } from '../../../../server/format';
import { staffAccess } from '../../../../server/guard';
import { loadSupportQueue } from '../../../../server/support';

const pageOf = (value: unknown) => {
  const number = typeof value === 'string' ? Number(value) : 0;
  return Number.isInteger(number) && number >= 0 && number < 1000 ? number : 0;
};

/**
 * Destek masası (SUPPORT, ADR-0062): sahipsiz, üstlendiklerim, açık ve kapanan talepler; yanıt
 * süresi en yakın olan önce. Süresi geçen talepler işaretlenir.
 */
export default async function SupportQueuePage({
  params,
  searchParams,
}: PageProps<'/[locale]/[market]/support'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, 'SUPPORT');
  if (!access.ok) return <NoAccess />;
  const query = await searchParams;
  const view = deskView(query.view);
  const category = deskCategory(query.category);
  const page = pageOf(query.page);
  const t = await getTranslations();
  const format = await formatters(access.market);
  const result = await loadSupportQueue(access.market, view, category, page);
  const base = `/${marketSegment(access.market)}/support`;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">{t('admin.support.title')}</h1>
        <p className="text-muted-foreground">{t('admin.support.body')}</p>
      </div>
      {result.ok ? (
        <p className="text-sm text-muted-foreground" data-testid="desk-counts">
          {t('admin.support.counts', result.data.counts)}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <nav className="flex gap-1" aria-label={t('admin.support.views.label')}>
          {DESK_VIEWS.map((item) => (
            <Link
              key={item}
              href={`${base}?${deskQuery(item, category, 0)}`}
              aria-current={item === view ? 'page' : undefined}
              className={cn(
                'rounded-md px-3 py-1.5 text-sm font-medium',
                item === view ? 'bg-primary text-primary-foreground' : 'hover:bg-muted',
              )}
            >
              {t(`admin.support.views.${item}`)}
            </Link>
          ))}
        </nav>
        <nav className="flex flex-wrap gap-1 text-sm" aria-label={t('admin.support.category')}>
          <Link
            href={`${base}?${deskQuery(view, undefined, 0)}`}
            aria-current={!category ? 'page' : undefined}
            className={cn(
              'rounded-md px-2 py-1',
              !category ? 'bg-muted font-medium' : 'hover:bg-muted',
            )}
          >
            {t('admin.support.allCategories')}
          </Link>
          {SUPPORT_CATEGORIES.map((c) => (
            <Link
              key={c}
              href={`${base}?${deskQuery(view, c, 0)}`}
              aria-current={c === category ? 'page' : undefined}
              className={cn(
                'rounded-md px-2 py-1',
                c === category ? 'bg-muted font-medium' : 'hover:bg-muted',
              )}
            >
              {t(`support.categories.${c}`)}
            </Link>
          ))}
        </nav>
      </div>
      {!result.ok ? (
        <Alert tone="danger">{result.error.message}</Alert>
      ) : result.data.items.length === 0 ? (
        <Card>
          <p className="text-muted-foreground">{t(`admin.support.empty.${view}`)}</p>
        </Card>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="desk-queue">
          {result.data.items.map((ticket) => (
            <li key={ticket.id}>
              <Card className="flex flex-col gap-2 p-4" data-testid="desk-item">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={ticket.status === 'OPEN' ? 'accent' : 'neutral'}>
                    {t(`support.statuses.${ticket.status}`)}
                  </Badge>
                  {ticket.priority !== 'NORMAL' ? (
                    <Badge tone={priorityTone(ticket.priority)}>
                      {t(`support.priorities.${ticket.priority}`)}
                    </Badge>
                  ) : null}
                  {ticket.overdue ? (
                    <Badge tone="accent" data-testid="desk-overdue">
                      {t('admin.support.overdue')}
                    </Badge>
                  ) : null}
                  <Link
                    href={`${base}/${ticket.id}`}
                    className="truncate font-semibold text-primary hover:underline"
                  >
                    {ticket.subject}
                  </Link>
                </div>
                <p className="text-sm text-muted-foreground">
                  {[
                    ticket.reference,
                    t(`support.categories.${ticket.category}`),
                    ticket.user.name ?? ticket.user.id,
                    ticket.assignee
                      ? ticket.assignee.mine
                        ? t('admin.support.ownerMe')
                        : t('admin.support.ownerOther', { name: ticket.assignee.name ?? '' })
                      : t('admin.support.ownerNone'),
                    ticket.respondBy
                      ? t('admin.support.respondBy', { at: format.dateTime(ticket.respondBy) })
                      : ticket.closedAt
                        ? t('admin.support.closedAt', { at: format.dateTime(ticket.closedAt) })
                        : t('admin.support.waitingUser'),
                    ticket.rating ? t('admin.support.rated', { rating: ticket.rating }) : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </Card>
            </li>
          ))}
        </ul>
      )}
      {result.ok && (result.data.nextPage || page > 0) ? (
        <nav className="flex gap-3 text-sm" aria-label={t('admin.support.pages')}>
          {page > 0 ? (
            <Link
              href={`${base}?${deskQuery(view, category, page - 1)}`}
              className="text-primary hover:underline"
            >
              {t('admin.support.previous')}
            </Link>
          ) : null}
          {result.data.nextPage ? (
            <Link
              href={`${base}?${deskQuery(view, category, result.data.nextPage)}`}
              className="text-primary hover:underline"
            >
              {t('admin.support.next')}
            </Link>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}
