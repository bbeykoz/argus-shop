import { Alert, Badge, Card } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { NoAccess } from '../../../../components/shell';
import { Link } from '../../../../i18n/navigation';
import { sortedReasons } from '../../../../lib/moderation';
import { marketSegment } from '../../../../lib/staff';
import { formatters } from '../../../../server/format';
import { staffAccess } from '../../../../server/guard';
import { loadReportQueue } from '../../../../server/moderation';

function pageNumber(value: unknown): number {
  const number = typeof value === 'string' ? Number(value) : 0;
  return Number.isInteger(number) && number >= 0 && number < 1000 ? number : 0;
}

/** Şikâyet kuyruğu (MODERATOR): en çok açık şikâyeti olan ilan önce (ADR-0016). */
export default async function ReportsPage({
  params,
  searchParams,
}: PageProps<'/[locale]/[market]/reports'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, 'MODERATOR');
  if (!access.ok) return <NoAccess />;
  const page = pageNumber((await searchParams).page);
  const t = await getTranslations();
  const format = await formatters(access.market);
  const result = await loadReportQueue(access.market, page);
  const base = `/${marketSegment(access.market)}`;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">{t('admin.reports.title')}</h1>
        <p className="text-muted-foreground">{t('admin.reports.body')}</p>
      </div>
      {!result.ok ? (
        <Alert tone="danger">{result.error.message}</Alert>
      ) : result.data.items.length === 0 ? (
        <Card>
          <p className="text-muted-foreground">{t('admin.reports.empty')}</p>
        </Card>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="report-queue">
          {result.data.items.map((item) => (
            <li key={item.listing.id}>
              <Card className="flex gap-4 p-4" data-testid="report-item">
                {item.listing.cover ? (
                  // eslint-disable-next-line @next/next/no-img-element -- depodan küçük görsel
                  <img
                    src={item.listing.cover}
                    alt=""
                    className="size-20 shrink-0 rounded-md object-cover"
                  />
                ) : (
                  <div className="size-20 shrink-0 rounded-md bg-muted" />
                )}
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <Link
                    href={`${base}/moderation/${item.listing.id}`}
                    className="truncate font-semibold text-primary hover:underline"
                  >
                    {item.listing.title}
                  </Link>
                  <p className="text-sm text-muted-foreground">
                    {[
                      t('admin.reports.count', { count: item.openReports }),
                      t(`listing.status.${item.listing.status}`),
                      item.lastReportedAt
                        ? t('admin.reports.lastAt', { date: format.dateTime(item.lastReportedAt) })
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {sortedReasons(item.reasons).map(([reason, count]) => (
                      <Badge key={reason} tone="accent">
                        {t(`listing.reports.reasons.${reason}`)}
                        {` ${count}`}
                      </Badge>
                    ))}
                  </div>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-4 text-sm font-medium">
        {page > 0 ? (
          <Link href={`${base}/reports?page=${page - 1}`} className="text-primary hover:underline">
            {t('admin.reports.previous')}
          </Link>
        ) : null}
        {result.ok && result.data.nextPage !== null ? (
          <Link
            href={`${base}/reports?page=${result.data.nextPage}`}
            className="text-primary hover:underline"
          >
            {t('admin.reports.next')}
          </Link>
        ) : null}
      </div>
    </div>
  );
}
