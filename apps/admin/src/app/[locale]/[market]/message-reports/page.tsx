import { Alert, Badge, Card } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { NoAccess } from '../../../../components/shell';
import { Link } from '../../../../i18n/navigation';
import { marketSegment } from '../../../../lib/staff';
import { formatters } from '../../../../server/format';
import { staffAccess } from '../../../../server/guard';
import { loadMessageReportQueue } from '../../../../server/moderation';

function pageNumber(value: unknown): number {
  const number = typeof value === 'string' ? Number(value) : 0;
  return Number.isInteger(number) && number >= 0 && number < 1000 ? number : 0;
}

/** Mesaj şikâyeti kuyruğu (MODERATOR, ADR-0029): açık şikâyetler, en eskisi önce. */
export default async function MessageReportsPage({
  params,
  searchParams,
}: PageProps<'/[locale]/[market]/message-reports'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, 'MODERATOR');
  if (!access.ok) return <NoAccess />;
  const page = pageNumber((await searchParams).page);
  const t = await getTranslations();
  const format = await formatters(access.market);
  const result = await loadMessageReportQueue(access.market, page);
  const base = `/${marketSegment(access.market)}/message-reports`;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">{t('admin.messageReports.title')}</h1>
        <p className="text-muted-foreground">{t('admin.messageReports.body')}</p>
      </div>
      {!result.ok ? (
        <Alert tone="danger">{result.error.message}</Alert>
      ) : result.data.items.length === 0 ? (
        <Card>
          <p className="text-muted-foreground">{t('admin.messageReports.empty')}</p>
        </Card>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="message-report-queue">
          {result.data.items.map((item) => (
            <li key={item.id}>
              <Card className="flex flex-col gap-2 p-4" data-testid="message-report-item">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="accent">{t(`web.messages.reasons.${item.reason}`)}</Badge>
                  {item.crossMarket ? (
                    <Badge tone="neutral">{t('admin.messageReports.crossMarket')}</Badge>
                  ) : null}
                  <Link
                    href={`${base}/${item.id}`}
                    className="truncate font-semibold text-primary hover:underline"
                  >
                    {item.listingTitle ?? t('admin.messageReports.listingGone')}
                  </Link>
                </div>
                <p className="text-sm text-muted-foreground">
                  {[
                    t(`admin.messageReports.reporter.${item.reporterSide}`),
                    item.hasMessage ? t('admin.messageReports.hasMessage') : null,
                    format.dateTime(item.createdAt),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {item.note ? <p className="line-clamp-2 text-sm">{item.note}</p> : null}
              </Card>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-4 text-sm font-medium">
        {page > 0 ? (
          <Link href={`${base}?page=${page - 1}`} className="text-primary hover:underline">
            {t('admin.reports.previous')}
          </Link>
        ) : null}
        {result.ok && result.data.nextPage !== null ? (
          <Link
            href={`${base}?page=${result.data.nextPage}`}
            className="text-primary hover:underline"
          >
            {t('admin.reports.next')}
          </Link>
        ) : null}
      </div>
    </div>
  );
}
