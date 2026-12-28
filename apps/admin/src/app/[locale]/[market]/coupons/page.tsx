import { Alert, Badge, Card } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { ActionButton } from '../../../../components/action-button';
import { CouponForm } from '../../../../components/coupons/coupon-form';
import { Pager, ViewNav } from '../../../../components/finance/view-nav';
import { NoAccess } from '../../../../components/shell';
import {
  COUPON_FILTERS,
  couponQuery,
  couponSource,
  type AdminCoupon,
  type CouponState,
} from '../../../../lib/coupons';
import { marketSegment } from '../../../../lib/staff';
import { pageOf } from '../../../../lib/users';
import { disableCouponAction } from '../../../../server/actions/coupons';
import { loadCoupons } from '../../../../server/coupons';
import { formatters } from '../../../../server/format';
import { staffAccess } from '../../../../server/guard';

const TONES: Record<CouponState, 'trust' | 'accent' | 'neutral'> = {
  ACTIVE: 'trust',
  SOLD_OUT: 'accent',
  ENDED: 'neutral',
  DISABLED: 'neutral',
};

/** Kuponlar (FINANCE, rakip 2, ADR-0119): Argus kuponu açma, bütün kuponların kullanımı. */
export default async function CouponsPage({
  params,
  searchParams,
}: PageProps<'/[locale]/[market]/coupons'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, 'FINANCE');
  if (!access.ok) return <NoAccess />;
  const query = await searchParams;
  const source = couponSource(query.source);
  const page = pageOf(query.page);
  const t = await getTranslations();
  const format = await formatters(access.market);
  const result = await loadCoupons(access.market, source, page);
  const market = marketSegment(access.market);
  const base = `/${market}/coupons`;
  const views = [undefined, ...COUPON_FILTERS].map((filter) => ({
    key: filter ?? 'all',
    href: `${base}${couponQuery(filter, 0)}`,
    label: t(`admin.coupons.filter.${filter ?? 'all'}`),
    current: filter === source,
  }));
  const conditions = (coupon: AdminCoupon) =>
    [
      coupon.maxDiscount ? `≤ ${format.money(coupon.maxDiscount)}` : null,
      coupon.minBasket.amountMinor > 0
        ? t('admin.coupons.list.minBasket', { amount: format.money(coupon.minBasket) ?? '' })
        : null,
      t('admin.coupons.list.ends', { date: format.dateTime(coupon.endsAt) }),
      coupon.usageLimit === null
        ? t('admin.coupons.list.used', { used: coupon.used })
        : t('admin.coupons.list.usedOf', { used: coupon.used, limit: coupon.usageLimit }),
      t('admin.coupons.list.given', { amount: format.money(coupon.given) ?? '' }),
    ]
      .filter(Boolean)
      .join(' · ');

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">{t('admin.coupons.title')}</h1>
        <p className="text-muted-foreground">{t('admin.coupons.body')}</p>
      </div>
      {!result.ok ? (
        <Alert tone="danger">{result.error.message}</Alert>
      ) : (
        <>
          <Card className="flex flex-col gap-3">
            <h2 className="font-semibold">{t('admin.coupons.new')}</h2>
            <CouponForm
              market={market}
              currency={result.data.currency}
              maxDays={result.data.maxDays}
            />
          </Card>
          <ViewNav label={t('admin.coupons.filter.label')} items={views} />
          {result.data.items.length === 0 ? (
            <Card>
              <p className="text-muted-foreground">{t('admin.coupons.list.empty')}</p>
            </Card>
          ) : (
            <ul className="flex flex-col gap-3" data-testid="coupon-list">
              {result.data.items.map((coupon) => (
                <li key={coupon.id}>
                  <Card
                    className="flex flex-wrap items-center justify-between gap-3 p-4"
                    data-testid="coupon-item"
                  >
                    <div className="flex min-w-0 flex-col gap-1">
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="font-bold tracking-wider">{coupon.code}</span>
                        <Badge tone={TONES[coupon.state]}>
                          {t(`admin.coupons.state.${coupon.state}`)}
                        </Badge>
                        <Badge tone="neutral">
                          {coupon.store?.name ?? t(`admin.coupons.filter.${coupon.source}`)}
                        </Badge>
                        {coupon.listed ? null : (
                          <Badge tone="neutral">{t('admin.coupons.list.hidden')}</Badge>
                        )}
                        <span className="font-semibold tabular-nums">
                          {t('admin.coupons.list.value', {
                            value: coupon.percentBps
                              ? t('admin.coupons.list.percent', {
                                  value: coupon.percentBps / 100,
                                })
                              : (format.money(coupon.amount) ?? ''),
                          })}
                        </span>
                      </p>
                      <p className="text-sm text-muted-foreground">{conditions(coupon)}</p>
                    </div>
                    {coupon.state === 'ACTIVE' ? (
                      <ActionButton
                        action={disableCouponAction.bind(null, market, coupon.id)}
                        label={t('admin.coupons.disable')}
                        variant="outline"
                        size="sm"
                        testId="coupon-disable"
                      />
                    ) : null}
                  </Card>
                </li>
              ))}
            </ul>
          )}
          <Pager
            label={t('admin.users.pages')}
            previous={
              page > 0
                ? {
                    href: `${base}${couponQuery(source, page - 1)}`,
                    label: t('admin.users.previous'),
                  }
                : null
            }
            next={
              result.data.hasMore
                ? { href: `${base}${couponQuery(source, page + 1)}`, label: t('admin.users.next') }
                : null
            }
          />
        </>
      )}
    </div>
  );
}
