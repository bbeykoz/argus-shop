import { Alert, Badge, Card } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { AddDomainForm } from '../../../../components/phishing/forms';
import { NoAccess } from '../../../../components/shell';
import { Link } from '../../../../i18n/navigation';
import { pageOf } from '../../../../lib/penalties';
import { PHISHING_STATUSES, statusOf } from '../../../../lib/phishing';
import { marketSegment } from '../../../../lib/staff';
import { formatters } from '../../../../server/format';
import { staffAccess } from '../../../../server/guard';
import { loadPhishingQueue } from '../../../../server/phishing';

/**
 * Sahte alan adları (RISK, ADR-0049): bekleyen, doğrulanmış ve reddedilenler; son görülen önce.
 * Görevli dış ihbarı buradan ekler.
 */
export default async function PhishingQueuePage({
  params,
  searchParams,
}: PageProps<'/[locale]/[market]/phishing'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, 'RISK');
  if (!access.ok) return <NoAccess />;
  const query = await searchParams;
  const status = statusOf(query.status);
  const page = pageOf(query.page);
  const t = await getTranslations('admin.phishing');
  const tPaging = await getTranslations('admin.appeals');
  const format = await formatters(access.market);
  const result = await loadPhishingQueue(access.market, status, page);
  const base = `/${marketSegment(access.market)}/phishing`;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">{t('title')}</h1>
        <p className="text-muted-foreground">{t('body')}</p>
      </div>
      <nav className="flex flex-wrap gap-2" aria-label={t('title')}>
        {PHISHING_STATUSES.map((s) => (
          <Link
            key={s}
            href={`${base}?status=${s}`}
            aria-current={s === status ? 'page' : undefined}
            className={
              s === status
                ? 'rounded-md bg-primary px-3 py-1 text-sm text-primary-foreground'
                : 'rounded-md border border-border px-3 py-1 text-sm hover:bg-muted'
            }
          >
            {t(`tabs.${s}`)}
          </Link>
        ))}
      </nav>
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="flex flex-col gap-3">
          {!result.ok ? (
            <Alert tone="danger">{result.error.message}</Alert>
          ) : result.data.items.length === 0 ? (
            <Card>
              <p className="text-muted-foreground">{t('empty')}</p>
            </Card>
          ) : (
            <>
              <ul className="flex flex-col gap-3" data-testid="phishing-queue">
                {result.data.items.map((item) => (
                  <li key={item.id}>
                    <Card className="flex flex-col gap-2 p-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`${base}/${item.id}`}
                          className="font-semibold break-all text-primary hover:underline"
                        >
                          {item.display}
                        </Link>
                        {item.sources.map((source) => (
                          <Badge key={source} tone="neutral">
                            {t(`sources.${source}`)}
                          </Badge>
                        ))}
                        {item.hasMx ? <Badge tone="accent">MX</Badge> : null}
                        {item.takedown !== 'NONE' ? (
                          <Badge tone="trust">{t(`takedown.${item.takedown}`)}</Badge>
                        ) : null}
                      </div>
                      <p className="text-sm text-muted-foreground">
                        {[
                          item.lookalikeOf ? t('lookalikeOf', { domain: item.lookalikeOf }) : null,
                          item.reportCount > 0
                            ? t('reportCount', { count: item.reportCount })
                            : null,
                          t('seen', {
                            first: format.dateTime(item.firstSeenAt),
                            last: format.dateTime(item.lastSeenAt),
                          }),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </Card>
                  </li>
                ))}
              </ul>
              {result.data.hasMore ? (
                <Link
                  href={`${base}?status=${status}&page=${page + 1}`}
                  className="text-sm text-primary hover:underline"
                >
                  {tPaging('next')}
                </Link>
              ) : null}
            </>
          )}
        </div>
        <Card className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">{t('addTitle')}</h2>
          <AddDomainForm market={segment} />
        </Card>
      </div>
    </div>
  );
}
