import { Alert, Badge, Card } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { NoAccess } from '../../../../components/shell';
import { Link } from '../../../../i18n/navigation';
import { pageOf } from '../../../../lib/penalties';
import { marketSegment } from '../../../../lib/staff';
import { formatters } from '../../../../server/format';
import { staffAccess } from '../../../../server/guard';
import { loadDsaQueue } from '../../../../server/penalties';

/** E-postayla onaylanmış, karar bekleyen DSA bildirimleri (MODERATOR): en eski önce. */
export default async function DsaQueuePage({
  params,
  searchParams,
}: PageProps<'/[locale]/[market]/dsa-notices'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, 'MODERATOR');
  if (!access.ok) return <NoAccess />;
  const page = pageOf((await searchParams).page);
  const t = await getTranslations();
  const format = await formatters(access.market);
  const result = await loadDsaQueue(access.market, page);
  const base = `/${marketSegment(access.market)}/dsa-notices`;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">{t('admin.dsa.title')}</h1>
        <p className="text-muted-foreground">{t('admin.dsa.body')}</p>
      </div>
      {!result.ok ? (
        <Alert tone="danger">{result.error.message}</Alert>
      ) : result.data.items.length === 0 ? (
        <Card>
          <p className="text-muted-foreground">{t('admin.dsa.empty')}</p>
        </Card>
      ) : (
        <>
          <ul className="flex flex-col gap-3" data-testid="dsa-queue">
            {result.data.items.map((item) => (
              <li key={item.id}>
                <Card className="flex flex-wrap items-center gap-2 p-4">
                  <Badge tone="primary">{t(`dsa.reasons.${item.reason}`)}</Badge>
                  <Link
                    href={`${base}/${item.id}`}
                    className="truncate font-semibold text-primary hover:underline"
                  >
                    {item.listing.title ?? t('admin.dsa.listingGone')}
                  </Link>
                  <span className="text-sm text-muted-foreground">
                    {[
                      t('admin.dsa.reference', { reference: item.reference }),
                      item.verifiedAt
                        ? t('admin.dsa.verifiedAt', { at: format.dateTime(item.verifiedAt) })
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </Card>
              </li>
            ))}
          </ul>
          {result.data.hasMore ? (
            <Link
              href={`${base}?page=${page + 1}`}
              className="text-sm text-primary hover:underline"
            >
              {t('admin.appeals.next')}
            </Link>
          ) : null}
        </>
      )}
    </div>
  );
}
