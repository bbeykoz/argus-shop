import { randomUUID } from 'node:crypto';
import { formatMoney } from '@argus/i18n';
import { listingSlugParam } from '@argus/types';
import { Alert, buttonVariants, Card } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { CheckoutForm } from '../../../../components/orders/checkout-form';
import { Link } from '../../../../i18n/navigation';
import { couponParam, couponSuggestions } from '../../../../lib/coupons';
import { isUuid } from '../../../../lib/listing-api';
import { selectionPrice, variantParam, variantText } from '../../../../lib/variants';
import { canSafePay } from '../../../../lib/listing-seo';
import { checkoutFulfillments, PUBLIC_ID } from '../../../../lib/orders';
import { pageContext } from '../../../../server/context';
import { loadMyCoupons, loadStoreCoupons } from '../../../../server/coupons';
import { loadAddressBook } from '../../../../server/addresses';
import { loadPlaces, loadPublicListing } from '../../../../server/listings';
import { loadQuote } from '../../../../server/orders';
import { requireUser } from '../../../../server/require-user';
import { PhishingNotice } from '../../../../components/phishing-notice';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.orders');
  return { title: t('checkout.title'), robots: { index: false } };
}

/**
 * Güvenli Öde ile satın alma (Faz 5f): "Hemen Al" veya kabul edilen teklif (`?offer=`).
 * Kart bilgisi burada sorulmaz; sipariş açılınca ödeme kuruluşunun sayfasına gidilir.
 */
export default async function BuyPage({
  params,
  searchParams,
}: PageProps<'/[locale]/buy/[listingId]'>) {
  const { listingId } = await params;
  const query = await searchParams;
  const offerId =
    typeof query.offer === 'string' && PUBLIC_ID.test(query.offer) ? query.offer : undefined;
  const coupon = couponParam(query.coupon);
  const me = await requireUser({
    pathname: '/buy/[listingId]',
    params: { listingId },
    query: {
      ...(isUuid(query.variant) ? { variant: query.variant } : {}),
      ...(offerId ? { offer: offerId } : {}),
      ...(coupon ? { coupon } : {}),
    },
  });
  if (!isUuid(listingId)) notFound();
  const listing = await loadPublicListing(listingId);
  if (!listing) notFound();
  const t = await getTranslations('web.orders');
  const tVariants = await getTranslations('web.variants');
  const { market, locale, config } = await pageContext();
  // Seçenekli ürün (ADR-0138): teklif ve eski bağlantı seçeneksiz gelir, önce beden sorulur.
  const variant = listing.variants ? variantParam(listing.variants, query.variant) : null;
  const unchosen = listing.variants && !variant ? listing.variants : null;
  const allowed = canSafePay({
    safePayment: listing.safePayment,
    status: listing.status,
    paymentsEnabled: config.payments.enabled,
    listingMarket: market,
    viewerMarket: me.market,
    isOwner: me.id === listing.seller.id,
  });
  const fulfillments = checkoutFulfillments(
    { ...listing, categoryKeys: listing.category.path.map((p) => p.key) },
    config,
  );
  // Araç ve emlakta kapora (Faz 8h): ek kimlik doğrulaması istenir.
  const deposit = fulfillments.includes('DEPOSIT');
  const first = fulfillments[0];
  const [quote, regions, book] =
    allowed && first && !unchosen
      ? await Promise.all([
          loadQuote(listing.id, offerId, first, deposit ? undefined : coupon, variant?.id),
          loadPlaces(),
          loadAddressBook(),
        ])
      : [null, [], { items: [], max: 0 }];
  const cover =
    (variant && listing.variants?.photos[variant.color]?.thumb) ?? listing.photos[0]?.thumb;
  const price = variant?.price ?? listing.price;
  const product = (
    <div className="flex items-center gap-3">
      {cover ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={cover}
          alt=""
          width={72}
          height={72}
          decoding="async"
          className="size-18 shrink-0 rounded-lg object-cover"
        />
      ) : null}
      <div className="flex min-w-0 flex-col gap-0.5">
        <Link
          href={{
            pathname: '/listing/[slug]',
            params: { slug: listingSlugParam(listing.slug, listing.id) },
          }}
          className="line-clamp-2 font-semibold hover:underline"
        >
          {listing.title}
        </Link>
        {variant && listing.variants ? (
          <span className="text-sm font-medium" data-testid="buy-variant">
            {variantText(listing.variants, variant)}
          </span>
        ) : null}
        {price ? (
          <span className="text-sm text-muted-foreground">{formatMoney(price, locale)}</span>
        ) : null}
      </div>
    </div>
  );
  // Teklifle alımda mağaza kuponu geçmez: önerilmez.
  const storeSlug = offerId ? undefined : listing.seller.store?.slug;
  const [mine, ofStore] =
    allowed && !deposit
      ? await Promise.all([loadMyCoupons(), storeSlug ? loadStoreCoupons(storeSlug) : []])
      : [[], []];
  const ready = allowed && first && quote?.ok ? { first, quote: quote.data } : null;

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-5 px-4 py-8" data-testid="buy-page">
      <h1 className="text-2xl font-bold">
        {deposit ? t('checkout.depositTitle') : t('checkout.title')}
      </h1>
      <PhishingNotice />
      {ready ? null : <Card>{product}</Card>}
      {!allowed || !first ? (
        <Alert tone="warning" data-testid="buy-unavailable">
          {t('checkout.unavailable')}
        </Alert>
      ) : unchosen ? (
        <Card className="flex flex-col gap-3" data-testid="buy-choose-variant">
          <h2 className="font-semibold">{tVariants('chooseTitle')}</h2>
          <ul className="flex flex-wrap gap-2">
            {unchosen.items
              .filter((item) => item.max > 0)
              .map((item) => (
                <li key={item.id}>
                  <Link
                    href={{
                      pathname: '/buy/[listingId]',
                      params: { listingId: listing.id },
                      query: {
                        variant: item.id,
                        ...(offerId ? { offer: offerId } : {}),
                        ...(coupon ? { coupon } : {}),
                      },
                    }}
                    className={buttonVariants({ variant: 'outline' })}
                    data-testid={`buy-variant-${item.size}-${item.color}`}
                  >
                    {variantText(unchosen, item)}
                    {selectionPrice(unchosen, {}).from && item.price ? (
                      <span className="ml-2 font-normal text-muted-foreground">
                        {formatMoney(item.price, locale)}
                      </span>
                    ) : null}
                  </Link>
                </li>
              ))}
          </ul>
        </Card>
      ) : quote && !quote.ok ? (
        <Alert tone="danger" data-testid="buy-error">
          {quote.error.message}
          {quote.error.code === 'kyc.errors.levelRequired' ? (
            <>
              {' '}
              <Link href="/account/verification" className="font-semibold underline">
                {t('checkout.verify')}
              </Link>
            </>
          ) : null}
        </Alert>
      ) : ready ? (
        <CheckoutForm
          product={product}
          listingId={listing.id}
          {...(variant ? { variantId: variant.id } : {})}
          {...(offerId ? { offerId } : {})}
          locale={locale}
          idempotencyKey={randomUUID()}
          fulfillments={fulfillments}
          initial={{ fulfillment: ready.first, quote: ready.quote }}
          coupons={couponSuggestions(mine, ofStore)}
          book={book}
          regions={regions}
          codCarriers={config.cashOnDelivery.carriers}
          {...(deposit
            ? {
                deposit: {
                  appointmentDays: config.deposit.appointmentDays,
                  releaseHours: config.deposit.releaseHours,
                },
              }
            : {})}
        />
      ) : null}
    </div>
  );
}
