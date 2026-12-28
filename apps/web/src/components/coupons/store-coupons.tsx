import { formatMoney } from '@argus/i18n';
import { buttonVariants } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { Link } from '../../i18n/navigation';
import { bestCouponPrice, couponProgress, type CouponView } from '../../lib/coupons';
import type { Money } from '../../lib/orders';
import { pageContext } from '../../server/context';
import { CouponCopy } from './coupon-copy';
import { CouponTicket } from './coupon-ticket';

/** Mağaza sayfasındaki bilet şeridi; kupon yoksa hiç çizilmez. */
export async function StoreCouponStrip({ coupons }: { readonly coupons: readonly CouponView[] }) {
  if (coupons.length === 0) return null;
  const t = await getTranslations('web.coupons');
  const { locale, date } = await pageContext();
  return (
    <section aria-labelledby="store-coupons" className="flex flex-col gap-3">
      <h2 id="store-coupons" className="text-lg font-bold">
        {t('storeTitle')}
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="store-coupons">
        {coupons.map((coupon) => (
          <li key={coupon.code}>
            <CouponTicket coupon={coupon} locale={locale} ends={date(coupon.endsAt)}>
              <CouponCopy code={coupon.code} />
            </CouponTicket>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Ürün sayfası: "Kuponla 1.600 ₺". Fiyat alt sınırı tutmayan kuponda yalnızca koşul yazar. */
export async function ProductCoupons({
  coupons,
  price,
}: {
  readonly coupons: readonly CouponView[];
  readonly price: Money;
}) {
  if (coupons.length === 0) return null;
  const t = await getTranslations('web.coupons');
  const { locale, date, config } = await pageContext();
  const best = bestCouponPrice(coupons, price, config.coupons);
  const shown = best?.coupon ?? coupons[0]!;
  return (
    <section
      className="flex flex-col gap-2"
      aria-label={t('storeTitle')}
      data-testid="product-coupon"
    >
      {best ? (
        <p className="flex items-baseline justify-between gap-3 rounded-lg bg-trust/10 px-3 py-2">
          <span className="text-sm font-semibold text-trust">{t('withCoupon')}</span>
          <span
            className="text-xl font-extrabold tabular-nums text-trust"
            data-testid="product-coupon-price"
          >
            {formatMoney(best.price, locale)}
          </span>
        </p>
      ) : null}
      <CouponTicket coupon={shown} locale={locale} ends={date(shown.endsAt)}>
        <CouponCopy code={shown.code} />
      </CouponTicket>
      {coupons.length > 1 ? (
        <Link
          href={{ pathname: '/store/[slug]', params: { slug: shown.store!.slug } }}
          className="self-start text-sm font-medium text-primary hover:underline"
        >
          {t('allOfStore', { count: coupons.length })}
        </Link>
      ) : null}
    </section>
  );
}

/** Sepette mağazanın kuponları: tek dokunuşla uygulanır, alt sınıra kalan tutar çubukta. */
export async function CartStoreCoupons({
  coupons,
  basketMinor,
  applied,
}: {
  readonly coupons: readonly CouponView[];
  readonly basketMinor: number;
  readonly applied: string | undefined;
}) {
  if (coupons.length === 0) return null;
  const t = await getTranslations('web.coupons');
  const { locale, date } = await pageContext();
  return (
    <ul className="grid gap-3 sm:grid-cols-2" data-testid="cart-store-coupons">
      {coupons.map((coupon) => {
        const { percent, missing } = couponProgress(coupon, basketMinor);
        return (
          <li key={coupon.code}>
            <CouponTicket coupon={coupon} locale={locale} ends={date(coupon.endsAt)}>
              {applied === coupon.code ? (
                <p className="text-sm font-bold text-trust before:mr-1 before:content-['✓']">
                  {t('applied')}
                </p>
              ) : missing ? (
                <div className="flex flex-col gap-1">
                  <div className="h-1.5 overflow-hidden rounded-full bg-border" aria-hidden>
                    <div
                      className="h-full rounded-full bg-trust"
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                  <p className="text-xs font-semibold">
                    {t('missing', { amount: formatMoney(missing, locale) })}
                  </p>
                </div>
              ) : (
                <Link
                  href={{ pathname: '/cart', query: { coupon: coupon.code } }}
                  scroll={false}
                  prefetch={false}
                  className={buttonVariants({ variant: 'outline', size: 'sm', className: 'w-fit' })}
                  data-testid={`cart-coupon-${coupon.code}`}
                >
                  {t('apply')}
                </Link>
              )}
            </CouponTicket>
          </li>
        );
      })}
    </ul>
  );
}
