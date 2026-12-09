import { Alert, Badge, Card, cn } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { NoAccess } from '../../../../components/shell';
import { Link } from '../../../../i18n/navigation';
import { mediationView, type MediationView } from '../../../../lib/mediation';
import { marketSegment } from '../../../../lib/staff';
import { formatters } from '../../../../server/format';
import { staffAccess } from '../../../../server/guard';
import { loadMediationQueue } from '../../../../server/mediation';

const VIEWS: readonly MediationView[] = ['open', 'mine'];

/**
 * Aracılı devir kuyruğu (SUPPORT, ADR-0041): "Bekleyenler" sahipsiz ödenmiş siparişler (en eskisi
 * önce), "Üstlendiklerim" görevlinin süren işleri.
 */
export default async function MediationQueuePage({
  params,
  searchParams,
}: PageProps<'/[locale]/[market]/mediation'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, 'SUPPORT');
  if (!access.ok) return <NoAccess />;
  const view = mediationView((await searchParams).view);
  const t = await getTranslations();
  const format = await formatters(access.market);
  const result = await loadMediationQueue(access.market, view);
  const base = `/${marketSegment(access.market)}/mediation`;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">{t('admin.mediation.title')}</h1>
        <p className="text-muted-foreground">{t('admin.mediation.body')}</p>
      </div>
      <nav className="flex gap-1" aria-label={t('admin.mediation.views.label')}>
        {VIEWS.map((item) => (
          <Link
            key={item}
            href={`${base}?view=${item}`}
            aria-current={item === view ? 'page' : undefined}
            className={cn(
              'rounded-md px-3 py-1.5 text-sm font-medium',
              item === view ? 'bg-primary text-primary-foreground' : 'hover:bg-muted',
            )}
          >
            {t(`admin.mediation.views.${item}`)}
          </Link>
        ))}
      </nav>
      {!result.ok ? (
        <Alert tone="danger">{result.error.message}</Alert>
      ) : result.data.items.length === 0 ? (
        <Card>
          <p className="text-muted-foreground">{t(`admin.mediation.empty.${view}`)}</p>
        </Card>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="mediation-queue">
          {result.data.items.map((order) => (
            <li key={order.id}>
              <Card className="flex flex-col gap-2 p-4" data-testid="mediation-item">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={order.accountSubmittedAt ? 'accent' : 'neutral'}>
                    {order.accountSubmittedAt
                      ? t('admin.mediation.submitted')
                      : t('admin.mediation.waitingSeller')}
                  </Badge>
                  <Link
                    href={`${base}/${order.id}`}
                    className="truncate font-semibold text-primary hover:underline"
                  >
                    {order.listing.title}
                  </Link>
                </div>
                <p className="text-sm text-muted-foreground">
                  {[
                    t(`web.orders.status.${order.status}` as 'web.orders.status.PAID'),
                    format.money(order.amounts.buyerTotal),
                    order.paidAt
                      ? t('admin.mediation.paidAt', { at: format.dateTime(order.paidAt) })
                      : null,
                    order.deadlines.autoRefund
                      ? t('admin.mediation.refundAt', {
                          at: format.dateTime(order.deadlines.autoRefund),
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
    </div>
  );
}
