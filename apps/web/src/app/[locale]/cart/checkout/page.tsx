import { randomUUID } from 'node:crypto';
import { formatMoney } from '@argus/i18n';
import type { Locale } from '@argus/types';
import { Alert, Card } from '@argus/ui';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { CartCheckoutForm } from '../../../../components/cart/cart-checkout-form';
import { CartTotals } from '../../../../components/cart/cart-totals';
import { PhishingNotice } from '../../../../components/phishing-notice';
import { getPathname, Link } from '../../../../i18n/navigation';
import type { CartLine } from '../../../../lib/cart';
import { loadCart } from '../../../../server/cart';
import { pageContext } from '../../../../server/context';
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
      </span>
      <span className="shrink-0 tabular-nums">{formatMoney(line.amounts!.item, locale)}</span>
    </li>
  );
}

/** Sepet ödemesi (giydirme d2): tek adres, mağazaya göre özet, tek "öde" düğmesi. */
export default async function CartCheckoutPage() {
  const me = await requireUser('/cart/checkout');
  const { market, locale } = await pageContext();
  const cart = me.market === market ? await loadCart() : null;
  // Sepet boşaldıysa (ürünler satıldı, başka sekmede ödendi) nedeni sepet sayfası söyler.
  if (!cart || cart.stores.length === 0) redirect(getPathname({ href: '/cart', locale }));
  const t = await getTranslations('web.cart');
  const tOrders = await getTranslations('web.orders');
  const regions = cart.needsAddress ? await loadPlaces() : [];

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-5 px-4 py-8" data-testid="cart-checkout">
      <Link href="/cart" className="w-fit text-sm text-muted-foreground hover:underline">
        ‹ {t('checkout.back')}
      </Link>
      <h1 className="text-2xl font-bold">{t('checkout.title')}</h1>
      <PhishingNotice />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        {me.kycLevel >= 1 ? (
          <CartCheckoutForm
            idempotencyKey={randomUUID()}
            totalMinor={cart.totals.total.amountMinor}
            totalText={formatMoney(cart.totals.total, locale)}
            needsAddress={cart.needsAddress}
            regions={regions}
            pointCarriers={cart.pointDelivery.enabled ? cart.pointDelivery.carriers : []}
            postalCode={cart.postalCode}
          />
        ) : (
          <Alert tone="warning" data-testid="cart-verify-phone">
            {t('checkout.phone')}{' '}
            <Link href="/account/verification" className="font-semibold underline">
              {tOrders('checkout.verify')}
            </Link>
          </Alert>
        )}
        <Card className="order-first flex flex-col gap-4 lg:order-none lg:sticky lg:top-6">
          <h2 className="font-semibold">{t('summary')}</h2>
          {cart.stores.map((store) => (
            <section
              key={store.slug}
              className="flex flex-col gap-2"
              data-testid="cart-checkout-store"
            >
              <h3 className="text-sm font-semibold text-muted-foreground">{store.name}</h3>
              <ul className="flex flex-col gap-2">
                {store.items.map((line) => (
                  <SummaryLine key={line.listingId} line={line} locale={locale} />
                ))}
              </ul>
            </section>
          ))}
          <CartTotals totals={cart.totals} locale={locale} />
          <p className="rounded-lg bg-trust/10 p-3 text-xs text-trust">{t('escrow')}</p>
          <p className="text-xs text-muted-foreground">{tOrders('checkout.cardNote')}</p>
        </Card>
      </div>
    </div>
  );
}
