import { formatMoney } from '@argus/i18n';
import { Alert, Badge, Button } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { CouponForm } from '../../../../../components/coupons/coupon-form';
import { CouponTicket } from '../../../../../components/coupons/coupon-ticket';
import { Section } from '../../../../../components/page-shell';
import { Link } from '../../../../../i18n/navigation';
import type { CouponState } from '../../../../../lib/coupons';
import { disableCouponAction } from '../../../../../server/actions/coupons';
import { loadManagedCoupons } from '../../../../../server/coupons';
import { pageContext } from '../../../../../server/context';
import { requireUser } from '../../../../../server/require-user';
import { loadMyStore } from '../../../../../server/stores';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.coupons');
  return { title: t('manage.title'), robots: { index: false } };
}

const TONES: Record<CouponState, 'trust' | 'accent' | 'neutral'> = {
  ACTIVE: 'trust',
  SOLD_OUT: 'accent',
  ENDED: 'neutral',
  DISABLED: 'neutral',
};

/** Mağaza kuponları (rakip 2, ADR-0119): açma, kullanım ve verilen indirim, kapatma. */
export default async function StoreCouponsPage() {
  await requireUser('/account/store/coupons');
  const t = await getTranslations('web.coupons');
  const { locale, config, date } = await pageContext();
  const [mine, data] = await Promise.all([loadMyStore(), loadManagedCoupons()]);
  const store = mine?.store;
  const open = Boolean(store && mine?.subscriptions.some((s) => s.active) && data?.enabled);
  return (
    <div className="flex flex-col gap-6">
      <Link href="/account/store" className="w-fit text-sm text-muted-foreground hover:underline">
        ‹ {t('manage.back')}
      </Link>
      <Section title={t('manage.title')} description={t('manage.description')}>
        {open && store && data ? (
          <CouponForm
            store={{ slug: store.slug, name: store.name }}
            currency={config.currency}
            locale={locale}
            timeZone={config.timeZone}
            today={new Date().toISOString()}
            limits={data.limits}
          />
        ) : (
          <Alert tone="info" data-testid="coupons-closed">
            {t(data && !data.enabled ? 'manage.off' : 'manage.needPlan')}
          </Alert>
        )}
      </Section>
      {data && data.items.length > 0 ? (
        <Section title={t('manage.list')}>
          <ul className="grid gap-4 xl:grid-cols-2" data-testid="managed-coupons">
            {data.items.map((coupon) => (
              <li
                key={coupon.id}
                className="flex flex-col gap-2"
                data-testid="managed-coupon"
                data-state={coupon.state}
              >
                <CouponTicket coupon={coupon} locale={locale} ends={date(coupon.endsAt)}>
                  <p className="flex flex-wrap items-center gap-2 text-sm font-bold tracking-wider">
                    {coupon.code}
                    <Badge tone={TONES[coupon.state]}>{t(`state.${coupon.state}`)}</Badge>
                    {coupon.listed ? null : <Badge tone="neutral">{t('manage.hidden')}</Badge>}
                  </p>
                </CouponTicket>
                <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-sm">
                  <span className="text-muted-foreground">
                    {coupon.usageLimit === null
                      ? t('manage.used', { used: coupon.used })
                      : t('manage.usedOf', { used: coupon.used, limit: coupon.usageLimit })}
                    {' · '}
                    {t('manage.given', { amount: formatMoney(coupon.given, locale) })}
                  </span>
                  {coupon.state === 'ACTIVE' ? (
                    <form action={disableCouponAction.bind(null, coupon.id)}>
                      <Button
                        type="submit"
                        size="sm"
                        variant="outline"
                        aria-label={t('manage.disableOf', { code: coupon.code })}
                        data-testid="coupon-disable"
                      >
                        {t('manage.disable')}
                      </Button>
                    </form>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </div>
  );
}
