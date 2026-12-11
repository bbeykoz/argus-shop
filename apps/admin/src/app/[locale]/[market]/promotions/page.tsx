import { Alert, Badge, Button, Card, Input } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { Pager, ViewNav } from '../../../../components/finance/view-nav';
import { NoAccess } from '../../../../components/shell';
import { Link } from '../../../../i18n/navigation';
import { periodText } from '../../../../lib/invoices';
import {
  PROMOTION_STATUSES,
  promotionFilter,
  promotionQuery,
  type PromotionStatus,
} from '../../../../lib/promotions';
import { marketSegment } from '../../../../lib/staff';
import { pageOf } from '../../../../lib/users';
import { formatters } from '../../../../server/format';
import { staffAccess } from '../../../../server/guard';
import { loadPromotions } from '../../../../server/promotions';

const TONES: Record<PromotionStatus, 'trust' | 'accent' | 'neutral'> = {
  PAID: 'trust',
  PENDING: 'neutral',
  FAILED: 'accent',
};

/**
 * Doping ve vitrin satışları (FINANCE, ADR-0056): durum ve ay süzgeci, adet ve toplam. Ödenmiş
 * alımlar ödeme anına, diğerleri oluşturulma anına göre aya düşer.
 */
export default async function PromotionsPage({
  params,
  searchParams,
}: PageProps<'/[locale]/[market]/promotions'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, 'FINANCE');
  if (!access.ok) return <NoAccess />;
  const query = await searchParams;
  const filter = promotionFilter(query);
  const page = pageOf(query.page);
  const t = await getTranslations();
  const format = await formatters(access.market);
  const result = await loadPromotions(access.market, filter, page);
  const market = marketSegment(access.market);
  const base = `/${market}/promotions`;
  const periodOnly = filter.period ? { period: filter.period } : {};
  const views = PROMOTION_STATUSES.map((status) => ({
    key: status,
    href: `${base}${promotionQuery({ ...(status === 'PAID' ? {} : { status }), ...periodOnly }, 0)}`,
    label: t(`admin.promotions.status.${status}`),
    current: status === (filter.status ?? 'PAID'),
  }));
  const pageHref = (target: number) => `${base}${promotionQuery(filter, target)}`;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">{t('admin.promotions.title')}</h1>
        <p className="text-muted-foreground">{t('admin.promotions.body')}</p>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <ViewNav label={t('admin.promotions.filter.status')} items={views} />
        <form method="get" className="flex items-end gap-2" data-testid="promotion-period">
          {filter.status ? <input type="hidden" name="status" value={filter.status} /> : null}
          <label className="flex flex-col gap-1 text-sm">
            <span>{t('admin.promotions.filter.period')}</span>
            <Input type="month" name="period" defaultValue={filter.period ?? ''} />
          </label>
          <Button type="submit" variant="outline">
            {t('admin.promotions.filter.apply')}
          </Button>
        </form>
      </div>
      {!result.ok ? (
        <Alert tone="danger">{result.error.message}</Alert>
      ) : (
        <>
          <p className="font-semibold" data-testid="promotion-summary">
            {filter.period ? `${periodText(filter.period)} · ` : null}
            {t('admin.promotions.summary', {
              count: result.data.count,
              sum: format.money(result.data.sum) ?? '',
            })}
          </p>
          {result.data.items.length === 0 ? (
            <Card>
              <p className="text-muted-foreground">{t('admin.promotions.list.empty')}</p>
            </Card>
          ) : (
            <ul className="flex flex-col gap-3" data-testid="promotion-list">
              {result.data.items.map((item) => {
                const products = item.items
                  .map((line) =>
                    t('admin.promotions.list.item', {
                      product: t(`listing.promotions.kinds.${line.kind}.name`),
                      days: line.days,
                    }),
                  )
                  .join(', ');
                const when = item.paidAt
                  ? t('admin.promotions.list.paidAt', { date: format.dateTime(item.paidAt) })
                  : t('admin.promotions.list.createdAt', {
                      date: format.dateTime(item.createdAt),
                    });
                return (
                  <li key={item.id}>
                    <Card className="flex flex-col gap-2 p-4" data-testid="promotion-item">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={TONES[item.status]}>
                          {t(`admin.promotions.status.${item.status}`)}
                        </Badge>
                        <Badge tone="neutral">{t(`admin.promotions.method.${item.method}`)}</Badge>
                        <span className="font-semibold tabular-nums">
                          {format.money(item.amount)}
                        </span>
                      </div>
                      <p className="font-medium">{item.listingTitle}</p>
                      <p className="text-sm text-muted-foreground">
                        {products} · {when}
                      </p>
                      <Link
                        href={`/${market}/users/${item.sellerId}`}
                        className="self-start text-sm text-primary hover:underline"
                      >
                        {t('admin.promotions.list.seller', { id: item.sellerId })}
                      </Link>
                    </Card>
                  </li>
                );
              })}
            </ul>
          )}
          <Pager
            label={t('admin.users.pages')}
            previous={
              page > 0 ? { href: pageHref(page - 1), label: t('admin.users.previous') } : null
            }
            next={
              result.data.hasMore
                ? { href: pageHref(page + 1), label: t('admin.users.next') }
                : null
            }
          />
        </>
      )}
    </div>
  );
}
