import { cardFieldsForCategoryKey, sizeGuideFor } from '@argus/config';
import { formatNumber, formatPrice } from '@argus/i18n';
import type { Locale } from '@argus/types';
import { Card } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import type { PublicListing } from '../../lib/listing-api';
import { StickySummary } from '../detail/sticky-summary';
import { attributeText } from '../listing/listing-preview';
import { sizeLabel } from '../../lib/size-profile';
import { loadSizes } from '../../server/size-profile';
import { BasePriceOnly, VariantPrice } from '../variants/variant-price';
import { SizeGuide } from './size-guide';

const PRICE_ID = 'product-price';
const CHIP = 'rounded-full px-3 py-1 text-xs font-semibold';

function ShieldIcon() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      width={22}
      height={22}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6l8-3z" />
      <path d="M8.5 12.5l2.5 2.5 4.5-5" />
    </svg>
  );
}

function Chevron() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 20 20"
      width={16}
      height={16}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      className="transition-transform group-open/d:rotate-180 motion-reduce:transition-none"
    >
      <path d="M5 8l5 5 5-5" />
    </svg>
  );
}

/**
 * Ürün ilan sayfası (giydirme c, dolap düzeni): solda sayaçlı galeri, altında açılır Açıklama ve
 * Ürün detayları, teslimat ve sorular; sağda marka ve favori sayısı, başlık, fiyat kartı ve çipler,
 * eylemler (Satın Al, Teklif ver), Alıcı Koruması kutusu, satıcı kartı. Telefonda sağ sütun
 * galeriden hemen sonra gelir. Kart alanları kök kategorinin yapılandırmasından.
 */
export async function ProductDetail({
  listing,
  locale,
  date,
  gallery,
  actions,
  seller,
  store,
  summaryAction,
  map,
  aside,
  reviews,
  questions,
}: {
  readonly listing: PublicListing;
  readonly locale: Locale;
  readonly date: (value: string) => string;
  readonly gallery: ReactNode;
  readonly actions: ReactNode;
  /** Satıcı kartı; mağaza kutusu varsa çizilmez. */
  readonly seller: ReactNode;
  /** Mağaza kutusu (giydirme d1): eylemlerin hemen altında. */
  readonly store?: ReactNode;
  /** Sabit özet çubuğundaki ana eylem (ör. Satın Al). */
  readonly summaryAction?: ReactNode;
  /** Yaklaşık konum haritası (varsa). */
  readonly map?: ReactNode;
  /** Yan reklam alanı. */
  readonly aside?: ReactNode;
  /** Ürünü alanların yorumları (ADR-0137). */
  readonly reviews?: ReactNode;
  /** Soru-Cevap bölümü. */
  readonly questions?: ReactNode;
}) {
  const t = await getTranslations('web.product');
  const tListing = await getTranslations('web.listing');
  const tDelivery = await getTranslations('listing.delivery');
  const place = listing.location
    ? [...listing.location.path.map((p) => p.name), listing.location.neighborhood]
        .filter(Boolean)
        .join(', ')
    : null;
  const yesNo = (value: boolean) => tListing(value ? 'yes' : 'no');
  const fields = cardFieldsForCategoryKey(listing.category.path[0]?.key ?? '');
  const text = (key: string) => {
    if (!fields.some((field) => field === key)) return null;
    const attribute = listing.attributes.find((a) => a.key === key);
    return attribute ? attributeText(attribute, locale, yesNo, date) : null;
  };
  const brand = text('brand');
  const condition = text('condition');
  const size = text('size');
  const sizeValue = listing.attributes.find((a) => a.key === 'size')?.value;
  // Seçenekli üründe beden ilanın özelliği değil, alıcının seçimidir (ADR-0138).
  const sized = size !== null || listing.variants?.axes.some((axis) => axis.key === 'size');
  const sizeGuide = !sized ? null : sizeGuideFor(listing.category.path.at(-1)?.key ?? '');
  // Kişinin kayıtlı bedeni (ADR-0150): ürünün ya da stoktaki seçeneklerinin bedeniyle karşılaştırılır.
  const mine = sizeGuide ? ((await loadSizes())[sizeGuide.id] ?? []) : [];
  const offered = listing.variants
    ? listing.variants.items.filter((item) => item.max > 0).map((item) => item.size)
    : [sizeValue];
  const fits = mine.filter((own) => offered.includes(own));
  const price = listing.price ? (
    <VariantPrice locale={locale}>{formatPrice(listing.price, locale)}</VariantPrice>
  ) : null;
  const freeShipping = listing.shippingPayer === 'SELLER' && listing.delivery.includes('SHIPPING');
  const favorites = listing.favoriteCount ?? 0;

  return (
    <div
      className="grid gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:grid-rows-[auto_1fr]"
      data-testid="product-detail"
    >
      <StickySummary
        targetId={PRICE_ID}
        title={listing.title}
        price={price ?? tListing('noPrice')}
        facts={[brand, condition].filter((fact): fact is string => fact !== null)}
        seller={listing.seller.store?.name ?? listing.seller.displayName}
        photo={listing.photos[0]?.thumb ?? null}
        action={summaryAction}
      />
      <div className="min-w-0 lg:col-start-1 lg:row-start-1">{gallery}</div>
      <div className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start">
        <div className="flex items-center justify-between gap-3">
          {brand ? (
            <p
              className="text-sm font-extrabold uppercase tracking-[0.2em] text-muted-foreground"
              data-testid="product-brand"
            >
              {brand}
            </p>
          ) : (
            <span />
          )}
          {favorites > 0 ? (
            <p
              className="inline-flex items-center gap-1 text-sm font-semibold tabular-nums text-danger"
              data-testid="product-favorites"
            >
              <svg aria-hidden viewBox="0 0 24 24" width={16} height={16} fill="currentColor">
                <path d="M12 21s-7.5-4.6-9.5-9.1C1.1 8.6 3.3 5 6.8 5c2 0 3.4 1.1 4.2 2.4h2C13.8 6.1 15.2 5 17.2 5c3.5 0 5.7 3.6 4.3 6.9C19.5 16.4 12 21 12 21z" />
              </svg>
              <span className="sr-only">{t('favorites', { count: favorites })}</span>
              <span aria-hidden>{formatNumber(favorites, locale)}</span>
            </p>
          ) : null}
        </div>
        <h1 className="text-2xl font-semibold leading-tight" data-testid="preview-title">
          {listing.title}
        </h1>

        <Card className="flex flex-col gap-3" id={PRICE_ID}>
          <div className="flex flex-wrap items-baseline gap-3">
            {price ? (
              <p className="text-3xl font-extrabold text-price" data-testid="preview-price">
                {price}
              </p>
            ) : (
              <p className="text-lg font-semibold text-muted-foreground">{tListing('noPrice')}</p>
            )}
            {listing.previousPrice ? (
              <BasePriceOnly amountMinor={listing.price?.amountMinor}>
                <p className="text-sm text-muted-foreground line-through">
                  {formatPrice(listing.previousPrice, locale)}
                </p>
              </BasePriceOnly>
            ) : null}
          </div>
          <ul className="flex flex-wrap gap-1.5" data-testid="product-chips">
            {condition ? (
              <li className={`${CHIP} border border-border`} data-chip="condition">
                {condition}
              </li>
            ) : null}
            {size ? (
              <li className={`${CHIP} border border-border`} data-chip="size">
                {t('size', { size })}
              </li>
            ) : null}
            {mine.length > 0 ? (
              <li
                className={`${CHIP} ${fits.length > 0 ? 'bg-trust text-trust-foreground' : 'bg-muted text-muted-foreground'}`}
                data-chip="mySize"
              >
                {t(fits.length > 0 ? 'mySizeFits' : 'mySizeMissing', {
                  size: (fits.length > 0 ? fits : mine).map(sizeLabel).join(', '),
                })}
              </li>
            ) : null}
            {sizeGuide ? (
              <li>
                <SizeGuide
                  guide={sizeGuide}
                  current={typeof sizeValue === 'string' ? sizeValue : null}
                  locale={locale}
                />
              </li>
            ) : null}
            {listing.negotiable ? (
              <li className={`${CHIP} bg-chart/15 text-chart`} data-chip="negotiable">
                {t('negotiable')}
              </li>
            ) : null}
            {freeShipping ? (
              <li className={`${CHIP} bg-info text-info-foreground`} data-chip="freeShipping">
                {t('freeShipping')}
              </li>
            ) : null}
            {listing.safePayment ? (
              <li className={`${CHIP} bg-trust/15 text-trust`} data-chip="safePayment">
                {tListing('safePayment')}
              </li>
            ) : null}
          </ul>
        </Card>

        {actions}
        {store}

        {listing.safePayment ? (
          <section
            aria-labelledby="buyer-protection"
            className="flex gap-3 rounded-xl border border-trust/40 bg-trust/10 p-4"
            data-testid="buyer-protection"
          >
            <span className="mt-0.5 text-trust">
              <ShieldIcon />
            </span>
            <div className="flex flex-col gap-1.5 text-sm">
              <h2 id="buyer-protection" className="font-bold text-trust">
                {t('protection.title')}
              </h2>
              <ul className="flex list-disc flex-col gap-1 pl-4 text-muted-foreground">
                <li>{t('protection.paid')}</li>
                <li>{t('protection.refund')}</li>
              </ul>
            </div>
          </section>
        ) : null}

        {store ? null : seller}
        {aside}
      </div>
      {/* Geniş ekranda galerinin altı: açıklama, ayrıntılar, teslimat ve sorular. */}
      <div className="flex min-w-0 flex-col gap-6 lg:col-start-1 lg:row-start-2">
        <div className="divide-y divide-border rounded-xl border border-border bg-card">
          <details open className="group/d p-4" data-testid="product-description">
            <summary className="flex cursor-pointer list-none items-center justify-between font-semibold [&::-webkit-details-marker]:hidden">
              {t('description')}
              <Chevron />
            </summary>
            <p className="mt-3 whitespace-pre-line break-words text-sm leading-relaxed">
              {listing.description}
            </p>
          </details>
          {listing.attributes.length > 0 ? (
            <details open className="group/d p-4" data-testid="product-details">
              <summary className="flex cursor-pointer list-none items-center justify-between font-semibold [&::-webkit-details-marker]:hidden">
                {t('details')}
                <Chevron />
              </summary>
              <dl className="mt-3 flex flex-col text-sm">
                {listing.attributes.map((attribute) => (
                  <div
                    key={attribute.key}
                    className="flex justify-between gap-3 border-b border-border py-1.5 last:border-0"
                  >
                    <dt className="text-muted-foreground">{attribute.name}</dt>
                    <dd className="text-right font-medium">
                      {attributeText(attribute, locale, yesNo, date)}
                    </dd>
                  </div>
                ))}
              </dl>
            </details>
          ) : null}
        </div>

        {listing.delivery.length > 0 || place || listing.swap ? (
          <section
            className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 text-sm"
            data-testid="product-delivery"
          >
            <ul className="flex flex-wrap gap-1.5">
              {listing.delivery.map((option) => (
                <li key={option} className={`${CHIP} border border-border`}>
                  {tDelivery(option)}
                </li>
              ))}
              {listing.swap ? (
                <li className={`${CHIP} border border-border`}>{tListing('swap')}</li>
              ) : null}
            </ul>
            {place ? <p>{tListing('location', { place })}</p> : null}
            {map}
          </section>
        ) : null}

        {reviews}
        {questions}
      </div>
    </div>
  );
}
