import { Alert, Badge, Card, cn } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { NoAccess } from '../../../../components/shell';
import { Link } from '../../../../i18n/navigation';
import { marketSegment } from '../../../../lib/staff';
import { BUSINESS_VIEWS, businessView, pageOf } from '../../../../lib/users';
import { formatters } from '../../../../server/format';
import { staffAccess } from '../../../../server/guard';
import { loadBusinessQueue } from '../../../../server/users';

/**
 * Kurumsal belge incelemesi (RISK, ADR-0052): bekleyenler en eski gönderimden, kararlar en
 * yeniden. Onay KYC seviye 3'tür (kurumsal mağaza).
 */
export default async function BusinessReviewsPage({
  params,
  searchParams,
}: PageProps<'/[locale]/[market]/business-reviews'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, 'RISK');
  if (!access.ok) return <NoAccess />;
  const query = await searchParams;
  const view = businessView(query.status);
  const page = pageOf(query.page);
  const t = await getTranslations();
  const format = await formatters(access.market);
  const result = await loadBusinessQueue(access.market, view, page);
  const base = `/${marketSegment(access.market)}/business-reviews`;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">{t('admin.businessReviews.title')}</h1>
        <p className="text-muted-foreground">{t('admin.businessReviews.body')}</p>
      </div>
      <nav className="flex gap-1" aria-label={t('admin.businessReviews.views.label')}>
        {BUSINESS_VIEWS.map((item) => (
          <Link
            key={item}
            href={`${base}?status=${item}`}
            aria-current={item === view ? 'page' : undefined}
            className={cn(
              'rounded-md px-3 py-1.5 text-sm font-medium',
              item === view ? 'bg-primary text-primary-foreground' : 'hover:bg-muted',
            )}
          >
            {t(`admin.businessReviews.views.${item}`)}
          </Link>
        ))}
      </nav>
      {!result.ok ? (
        <Alert tone="danger">{result.error.message}</Alert>
      ) : result.data.items.length === 0 ? (
        <Card>
          <p className="text-muted-foreground">{t(`admin.businessReviews.empty.${view}`)}</p>
        </Card>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="business-queue">
          {result.data.items.map((item) => (
            <li key={item.userId}>
              <Card className="flex flex-col gap-2 p-4" data-testid="business-item">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={item.status === 'APPROVED' ? 'trust' : 'neutral'}>
                    {t(`admin.businessReviews.status.${item.status}`)}
                  </Badge>
                  <Link
                    href={`${base}/${item.userId}`}
                    className="truncate font-semibold text-primary hover:underline"
                  >
                    {item.legalName}
                  </Link>
                </div>
                <p className="text-sm text-muted-foreground">
                  {[
                    item.taxIdType,
                    item.city,
                    t('admin.businessReviews.documents', { count: item.documentCount }),
                    item.reviewedAt
                      ? t('admin.businessReviews.reviewedAt', {
                          at: format.dateTime(item.reviewedAt),
                        })
                      : item.submittedAt
                        ? t('admin.businessReviews.submittedAt', {
                            at: format.dateTime(item.submittedAt),
                          })
                        : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </Card>
            </li>
          ))}
        </ul>
      )}
      {result.ok && (page > 0 || result.data.hasMore) ? (
        <nav className="flex gap-4 text-sm font-medium" aria-label={t('admin.users.pages')}>
          {page > 0 ? (
            <Link
              href={`${base}?status=${view}&page=${page - 1}`}
              className="text-primary hover:underline"
            >
              {t('admin.users.previous')}
            </Link>
          ) : null}
          {result.data.hasMore ? (
            <Link
              href={`${base}?status=${view}&page=${page + 1}`}
              className="text-primary hover:underline"
            >
              {t('admin.users.next')}
            </Link>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}
