import { WORLDS } from '@argus/config';
import { formatMoney } from '@argus/i18n';
import { Alert, Avatar, buttonVariants, Card } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { CartIcon } from '../../../components/cart/cart-icon';
import { CancelGroupButton } from '../../../components/cart/pay-group-button';
import { CART_TITLE_ID } from '../../../components/cart/cart-events';
import { CartDropped } from '../../../components/cart/cart-dropped';
import { CartLine } from '../../../components/cart/cart-line';
import { CartTotals } from '../../../components/cart/cart-totals';
import { CartUndo } from '../../../components/cart/cart-undo';
import { CartCoupon } from '../../../components/coupons/cart-coupon';
import { CartStoreCoupons } from '../../../components/coupons/store-coupons';
import { CartMultiBuys } from '../../../components/multi-buy/cart-multi-buys';
import { Link } from '../../../i18n/navigation';
import { couponParam, couponSuggestions, listPrice } from '../../../lib/coupons';
import { loadCart, loadGuestCart } from '../../../server/cart';
import { loadMyCoupons } from '../../../server/coupons';
import { pageContext } from '../../../server/context';
import { signedInUser } from '../../../server/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.cart');
  return { title: t('title'), robots: { index: false } };
}

const storesWorld = WORLDS.find((world) => world.id === 'stores')!;

/** Ziyaretçide giriş sayfası araya girer ve ödeme sayfasına döner (`requireUser`). */
async function ApproveLink({
  testId,
  guest,
  coupon,
}: {
  readonly testId: string;
  readonly guest: boolean;
  readonly coupon: string | undefined;
}) {
  const t = await getTranslations('web.cart');
  return (
    <Link
      href={{ pathname: '/cart/checkout', ...(coupon ? { query: { coupon } } : {}) }}
      className={buttonVariants({ size: 'lg' })}
      data-testid={testId}
    >
      {t(guest ? 'approveGuest' : 'approve')}
    </Link>
  );
}

/**
 * Sepet (giydirme d2, trendyol deseni): mağazaya göre gruplu ürünler, eklendiğinden beri fiyat
 * değişimi, alınamayanlar nedeniyle, ödeme bekleyen sepetler ve tek özet. Mobilde özet altta sabit.
 * Ziyaretçinin sepeti çerezdedir ve aynı görünür; ödeme giriş ister (giydirme d5).
 */
export default async function CartPage({ searchParams }: PageProps<'/[locale]/cart'>) {
  const code = couponParam((await searchParams).coupon);
  const me = await signedInUser();
  const t = await getTranslations('web.cart');
  const { market, locale, dateTime } = await pageContext();
  const guest = me === null;
  const sameMarket = guest || me.market === market;
  const cart = guest ? await loadGuestCart() : sameMarket ? await loadCart(code) : null;
  if (!cart) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10" data-testid="cart-page">
        <h1 className="mb-4 text-2xl font-bold">{t('title')}</h1>
        <Alert tone={sameMarket ? 'danger' : 'info'} data-testid="cart-closed">
          {t(sameMarket ? 'unavailableNow' : 'otherMarket')}
        </Alert>
      </div>
    );
  }
  const messages = await getTranslations();
  const tCoupons = await getTranslations('web.coupons');
  /** API nedeni çeviri anahtarı olarak gelir (`payment.errors.*`, `digital.errors.*`). */
  const reasonText = (key: string) =>
    messages((messages.has(key as never) ? key : 'payment.errors.listingUnavailable') as never);
  const buyable = cart.stores.reduce((sum, store) => sum + store.items.length, 0);
  const total = formatMoney(cart.totals.total, locale);
  // Kupon hesap ister: ziyaretçinin kodu girişten sonra ödeme sayfasında uygulanır.
  const coupon = guest ? code : cart.coupon?.error === null ? cart.coupon.code : undefined;
  const suggestions = guest || buyable === 0 ? [] : couponSuggestions(await loadMyCoupons(), []);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-8" data-testid="cart-page">
      <CartUndo />
      <h1
        id={CART_TITLE_ID}
        tabIndex={-1}
        className="flex items-baseline gap-3 text-2xl font-bold outline-none"
      >
        {t('title')}
        {cart.count > 0 ? (
          <span className="text-sm font-medium text-muted-foreground" data-testid="cart-count">
            {t('count', { count: cart.count })}
          </span>
        ) : null}
      </h1>

      <CartDropped ids={cart.dropped ?? []} />

      {cart.pending.map((group) => (
        <section
          key={group.id}
          className="flex flex-wrap items-center gap-3 rounded-xl border border-chart/40 bg-chart/10 p-4"
          data-testid="cart-pending"
        >
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold">
              {t('pending.title', { count: group.count })} · {formatMoney(group.total, locale)}
            </h2>
            <p className="text-sm text-muted-foreground">
              {t('pending.hint', { date: dateTime(group.deadline) })}
            </p>
          </div>
          <Link
            href={{ pathname: '/cart/order/[id]', params: { id: group.id } }}
            className={buttonVariants({ variant: 'trust', size: 'sm' })}
            data-testid="cart-pending-pay"
          >
            {t('pending.cta')}
          </Link>
          <CancelGroupButton id={group.id} testId="cart-pending-cancel" size="sm" />
        </section>
      ))}

      {cart.count === 0 ? (
        <Card
          className="flex flex-col items-center gap-3 px-6 py-14 text-center"
          data-testid="cart-empty"
        >
          <span className="rounded-full bg-primary/15 p-5 text-primary">
            <CartIcon size={40} />
          </span>
          <p className="text-lg font-semibold">{t('empty.title')}</p>
          <p className="max-w-sm text-sm text-muted-foreground">{t('empty.hint')}</p>
          <Link
            href={{ pathname: '/explore/[world]', params: { world: storesWorld.slugs[locale] } }}
            className={buttonVariants()}
          >
            {t('empty.cta')}
          </Link>
        </Card>
      ) : null}

      {buyable > 0 || cart.unavailable.length > 0 ? (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="flex min-w-0 flex-col gap-4">
            {cart.stores.map((store) => (
              <Card key={store.slug} className="flex flex-col gap-4" data-testid="cart-store">
                <h2 className="border-b border-border pb-3">
                  <Link
                    href={{ pathname: '/store/[slug]', params: { slug: store.slug } }}
                    className="inline-flex items-center gap-2 font-bold hover:underline"
                  >
                    <Avatar name={store.name} src={store.logoUrl} size={28} decorative />
                    {store.name}
                  </Link>
                </h2>
                <CartMultiBuys multiBuys={store.multiBuys} storeSlug={store.slug} locale={locale} />
                <CartStoreCoupons
                  coupons={store.coupons}
                  basketMinor={store.items.reduce(
                    (sum, line) => sum + listPrice(line.amounts!).amountMinor,
                    0,
                  )}
                  applied={coupon}
                />
                <ul className="divide-y divide-border">
                  {store.items.map((line) => (
                    <CartLine key={line.ref} line={line} locale={locale} />
                  ))}
                </ul>
              </Card>
            ))}
            {cart.unavailable.length > 0 ? (
              <Card className="flex flex-col gap-4" data-testid="cart-unavailable">
                <h2 className="border-b border-border pb-3 font-bold text-muted-foreground">
                  {t('unavailable')}
                </h2>
                <ul className="divide-y divide-border">
                  {cart.unavailable.map((line) => (
                    <CartLine
                      key={line.ref}
                      line={line}
                      locale={locale}
                      reason={reasonText(line.reason!)}
                    />
                  ))}
                </ul>
              </Card>
            ) : null}
          </div>
          {buyable > 0 ? (
            <Card className="flex flex-col gap-4 lg:sticky lg:top-6" data-testid="cart-summary">
              <h2 className="font-semibold">{t('summary')}</h2>
              {guest ? (
                code ? (
                  <p className="text-sm text-trust" data-testid="cart-coupon-guest">
                    {tCoupons('guest', { code })}
                  </p>
                ) : null
              ) : (
                <CartCoupon
                  page="/cart"
                  outcome={cart.coupon}
                  suggestions={suggestions}
                  locale={locale}
                />
              )}
              <CartTotals totals={cart.totals} locale={locale} />
              <p className="rounded-lg bg-trust/10 p-3 text-xs text-trust">{t('escrow')}</p>
              <div className="hidden flex-col gap-2 lg:flex">
                <ApproveLink testId="cart-approve" guest={guest} coupon={coupon} />
              </div>
              {guest ? (
                <p className="text-center text-xs text-muted-foreground" data-testid="cart-guest">
                  {t('guestHint')}
                </p>
              ) : null}
            </Card>
          ) : null}
        </div>
      ) : null}

      {buyable > 0 ? (
        <div
          className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-4 border-t border-border bg-card-solid/95 px-4 py-3 shadow-[0_-8px_24px_rgb(0_0_0/0.35)] backdrop-blur lg:hidden"
          data-bottom-bar=""
          data-testid="cart-bar"
        >
          <p className="flex-1 text-xl font-extrabold tabular-nums text-price">{total}</p>
          <ApproveLink testId="cart-approve-mobile" guest={guest} coupon={coupon} />
        </div>
      ) : null}
    </div>
  );
}
