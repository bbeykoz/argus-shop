import { randomUUID } from 'node:crypto';
import { formatMoney } from '@argus/i18n';
import type { Locale } from '@argus/types';
import { Alert, Card } from '@argus/ui';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { CartCheckoutForm } from '../../../../components/cart/cart-checkout-form';
import { CartTotals } from '../../../../components/cart/cart-totals';
import { CartCoupon } from '../../../../components/coupons/cart-coupon';
import { PhishingNotice } from '../../../../components/phishing-notice';
import { getPathname, Link } from '../../../../i18n/navigation';
import type { CartLine } from '../../../../lib/cart';
import { couponParam, couponSuggestions, listPrice } from '../../../../lib/coupons';
import { loadCart } from '../../../../server/cart';
import { loadMyCoupons } from '../../../../server/coupons';
import { pageContext } from '../../../../server/context';
import { loadAddressBook } from '../../../../server/addresses';
import { loadPlaces } from '../../../../server/listings';
import { requireUser } from '../../../../server/require-user';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.cart');
  return { title: t('checkout.title'), robots: { index: false } };
}

function SummaryLine({ line, locale }: { readonly line: CartLine; readonly locale: Locale }) {
  return (
    <li className="flex items-center gap-3 text-sm">
      {line.cover ? (
        // Depodaki 320 px küçük görsel.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={line.cover}
          alt=""
          width={36}
          height={44}
          className="h-11 w-9 rounded object-cover"
        />
      ) : null}
      <span className="line-clamp-2 min-w-0 flex-1">
        {line.title}
        {line.quantity > 1 ? ` × ${line.quantity}` : ''}
        {line.variant ? (
          <span className="block text-xs text-muted-foreground">{line.variant}</span>
        ) : null}
      </span>
      <span className="shrink-0 tabular-nums">{formatMoney(listPrice(line.amounts!), locale)}</span>
    </li>
  );
}

/** Sepet ödemesi (giydirme d2): tek adres, mağazaya göre özet, tek "öde" düğmesi. */
export default async function CartCheckoutPage({
  searchParams,
}: PageProps<'/[locale]/cart/checkout'>) {
  const code = couponParam((await searchParams).coupon);
  const me = await requireUser({
    pathname: '/cart/checkout',
    ...(code ? { query: { coupon: code } } : {}),
  });
  const { market, locale } = await pageContext();
  const cart = me.market === market ? await loadCart(code) : null;
  // Sepet boşaldıysa (ürünler satıldı, başka sekmede ödendi) nedeni sepet sayfası söyler.
  if (!cart || cart.stores.length === 0) redirect(getPathname({ href: '/cart', locale }));
  const t = await getTranslations('web.cart');
  const tOrders = await getTranslations('web.orders');
  const [regions, book] = await Promise.all([
    cart.needsAddress ? loadPlaces() : [],
    loadAddressBook(),
  ]);
  const summary = (
    <Card className="flex flex-col gap-4">
      <h2 className="font-semibold">{t('summary')}</h2>
      {cart.stores.map((store) => (
        <section key={store.slug} className="flex flex-col gap-2" data-testid="cart-checkout-store">
          <h3 className="text-sm font-semibold text-muted-foreground">{store.name}</h3>
          <ul className="flex flex-col gap-2">
            {store.items.map((line) => (
              <SummaryLine key={line.ref} line={line} locale={locale} />
            ))}
          </ul>
        </section>
      ))}
      <CartCoupon
        page="/cart/checkout"
        outcome={cart.coupon}
        suggestions={couponSuggestions(
          await loadMyCoupons(),
          cart.stores.flatMap((store) => store.coupons),
        )}
        locale={locale}
      />
      <CartTotals totals={cart.totals} locale={locale} />
      <p className="rounded-lg bg-trust/10 p-3 text-xs text-trust">{t('escrow')}</p>
      <p className="text-xs text-muted-foreground">{tOrders('checkout.cardNote')}</p>
    </Card>
  );

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-5 px-4 py-8" data-testid="cart-checkout">
      <Link href="/cart" className="w-fit text-sm text-muted-foreground hover:underline">
        ‹ {t('checkout.back')}
      </Link>
      <h1 className="text-2xl font-bold">{t('checkout.title')}</h1>
      <PhishingNotice />
      {me.kycLevel >= 1 ? (
        <CartCheckoutForm
          idempotencyKey={randomUUID()}
          totalMinor={cart.totals.total.amountMinor}
          coupon={cart.coupon?.error === null ? cart.coupon.code : null}
          totalText={formatMoney(cart.totals.total, locale)}
          needsAddress={cart.needsAddress}
          book={book}
          regions={regions}
          pointCarriers={cart.pointDelivery.enabled ? cart.pointDelivery.carriers : []}
          postalCode={cart.postalCode}
          summary={summary}
        />
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_23rem]">
          <Alert tone="warning" data-testid="cart-verify-phone">
            {t('checkout.phone')}{' '}
            <Link href="/account/verification" className="font-semibold underline">
              {tOrders('checkout.verify')}
            </Link>
          </Alert>
          {summary}
        </div>
      )}
    </div>
  );
}
