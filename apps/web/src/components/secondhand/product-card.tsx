import { formatNumber, formatPrice } from '@argus/i18n';
import { listingSlugParam, type Locale } from '@argus/types';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { MorphLink, MorphScope, MorphSource } from '../transition/morph';
import type { ListingCard } from '../../lib/listing-api';
import { hoverPhoto, productChips, type ProductChip } from '../../lib/product-card';
import {
  dropPercent,
  stockBadge,
  storeRibbon,
  usesStoreCard,
  type RibbonKey,
} from '../../lib/store-card';
import { Stars } from '../reviews/stars';
import { VerifiedTick } from '../store/verified-tick';
import { VideoBadge } from '../listing/video-badge';
import { QuickLook } from './quick-look';

/** Çip tonları: durum sakin çerçeve, kargo bilgi mavisi, güvenli ödeme güven yeşili. */
const CHIP_TONE: Record<ProductChip['key'], string> = {
  condition: 'border border-border text-foreground',
  freeShipping: 'bg-info text-info-foreground',
  safePayment: 'bg-trust/15 text-trust',
};

/** Kampanya şeridi tonları (mağaza kartı). */
const RIBBON_TONE: Record<RibbonKey, string> = {
  freeShipping: 'bg-info text-info-foreground',
  fast: 'bg-trust text-trust-foreground',
};

function HeartIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" width={14} height={14} fill="currentColor">
      <path d="M12 21s-7.5-4.6-9.5-9.1C1.1 8.6 3.3 5 6.8 5c2 0 3.4 1.1 4.2 2.4h2C13.8 6.1 15.2 5 17.2 5c3.5 0 5.7 3.6 4.3 6.9C19.5 16.4 12 21 12 21z" />
    </svg>
  );
}

/**
 * Ürün kartı (giydirme c, dolap düzeni): kare görsel, büyük harf marka, iki satır başlık, fiyat
 * ve çipler. Fare üstünde kart kalkar, ikinci fotoğrafa geçer (tek fotoğrafta yakınlaşır) ve
 * "Hızlı bak" düğmesi belirir. Dokunmatikte (`hover: none`) ve azaltılmış harekette efekt yok.
 * `action` (kalp) ile Hızlı bak kartın bağlantısının dışındadır: iç içe etkileşimli öğe olmaz.
 *
 * `store` (giydirme d1, trendyol düzeni): etkin mağazanın ilanında fotoğrafın altında kampanya
 * şeridi, ilk satırda mağaza adı ve tik, mağaza puanı ve favori sayısı. Mağazasız ilan ürün
 * kartı olarak kalır. Giydirme d3: gerçek fiyat düşüşü, azalan stok ve satış adedi de mağaza
 * kartında; `rank` "Çok Satanlar" rafındaki sıradır.
 */
export async function ProductCard({
  card,
  locale,
  action,
  promoted = false,
  store = false,
  rank,
}: {
  readonly card: ListingCard;
  readonly locale: Locale;
  readonly action?: ReactNode;
  readonly promoted?: boolean;
  /** Mağaza düzeni (mağaza dünyası, mağaza araması ve mağaza sayfası). */
  readonly store?: boolean;
  readonly rank?: number;
}) {
  const t = await getTranslations('web');
  const shop = store && usesStoreCard(card) ? card.store : null;
  const ribbon = shop ? storeRibbon(card) : [];
  const stock = shop ? stockBadge(card) : null;
  const percent = shop ? dropPercent(card) : null;
  const sold = shop ? (card.soldCount ?? 0) : 0;
  const second = hoverPhoto(card);
  const chips = productChips(card, {
    freeShipping: t('product.freeShipping'),
    safePayment: t('listing.safePayment'),
  });
  // Kargo bedava mağaza kartında şeritte yazar; çipte tekrarlanmaz.
  const bodyChips = shop ? chips.filter((chip) => chip.key !== 'freeShipping') : chips;
  const favorites = card.favoriteCount ?? 0;
  const highlights = card.highlights;
  const border = highlights?.frame
    ? 'border-2 border-accent'
    : 'border border-border hover:border-primary hover:ring-1 hover:ring-primary focus-within:border-primary focus-within:ring-1 focus-within:ring-primary';
  // Kalkış ve yakınlaşma yalnızca `motion-safe`: Tailwind 4'te `translate`/`scale` ayrı CSS
  // özellikleridir, `transform-none` onları durdurmaz.
  const motion = 'motion-reduce:transition-none';
  return (
    <MorphScope kind="listing" id={card.id}>
      <article
        className={`group relative flex h-full flex-col overflow-hidden rounded-xl bg-card ${border} transition duration-200 motion-safe:hover:-translate-y-1 hover:shadow-xl hover:shadow-black/30 ${motion}`}
        data-frame={highlights?.frame ? 'true' : undefined}
        data-product-card
        data-store-card={shop ? 'true' : undefined}
      >
        <MorphLink
          href={{
            pathname: '/listing/[slug]',
            params: { slug: listingSlugParam(card.slug, card.id) },
          }}
          className="flex flex-1 flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          data-testid="listing-card"
        >
          <div className="relative aspect-square overflow-hidden bg-muted">
            {card.cover ? (
              // Depodaki 320 px küçük görsel; boyut sabit, yerleşim kaymaz.
              <MorphSource>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={card.cover}
                  alt=""
                  width={320}
                  height={320}
                  loading="lazy"
                  className={`h-full w-full object-cover transition duration-500 ${
                    second ? 'group-hover:opacity-0' : 'motion-safe:group-hover:scale-105'
                  } ${motion}`}
                />
              </MorphSource>
            ) : (
              // Fotoğrafsız ilan (ör. e-pin): boş blok yerine soluk işaret.
              <span
                aria-hidden
                className="flex h-full w-full items-center justify-center text-muted-foreground/40"
              >
                <svg
                  viewBox="0 0 24 24"
                  width={56}
                  height={56}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.25}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12.6 3H20a1 1 0 011 1v7.4a2 2 0 01-.6 1.4l-7.6 7.6a2 2 0 01-2.8 0l-6.4-6.4a2 2 0 010-2.8l7.6-7.6A2 2 0 0112.6 3zM16.5 7.5h.01" />
                </svg>
              </span>
            )}
            {second ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={second}
                alt=""
                width={320}
                height={320}
                loading="lazy"
                className={`absolute inset-0 h-full w-full object-cover opacity-0 transition duration-500 group-hover:opacity-100 ${motion}`}
                data-testid="product-card-second"
              />
            ) : null}
            <div className="absolute left-2 top-2 flex flex-col items-start gap-1">
              {rank ? (
                <span
                  className="flex h-8 min-w-8 items-center justify-center rounded-lg bg-primary px-1.5 text-base font-black tabular-nums text-primary-foreground shadow-md"
                  data-testid="store-card-rank"
                >
                  <span aria-hidden>{rank}</span>
                  <span className="sr-only">{t('storefront.rank', { rank })}</span>
                </span>
              ) : null}
              {stock ? (
                <span
                  className={`rounded-md px-2 py-0.5 text-xs font-bold ${
                    stock.left === 0
                      ? 'bg-black/70 text-white'
                      : 'bg-warning text-warning-foreground'
                  }`}
                  data-testid="store-card-stock"
                >
                  {stock.left === 0
                    ? t('storefront.stock.soldOut')
                    : t('storefront.stock.left', { count: stock.left })}
                </span>
              ) : null}
              {card.status === 'SOLD' ? (
                <span className="rounded-md bg-black/70 px-2 py-0.5 text-xs font-bold uppercase text-white">
                  {t('listing.sold')}
                </span>
              ) : null}
              {promoted ? (
                <span className="rounded-md bg-card-solid/90 px-2 py-0.5 text-xs font-medium">
                  {t('listing.promoted')}
                </span>
              ) : null}
              {highlights?.urgent ? (
                <span
                  className="rounded-md bg-danger px-2 py-0.5 text-xs font-bold text-danger-foreground"
                  data-testid="listing-card-urgent"
                >
                  {t('listing.urgent')}
                </span>
              ) : null}
              {card.hasVideo ? <VideoBadge label={t('listing.video')} /> : null}
            </div>
            {ribbon.length > 0 ? (
              <ul
                className="absolute inset-x-0 bottom-0 flex text-center text-[0.7rem] font-bold"
                data-testid="store-card-ribbon"
              >
                {ribbon.map((key) => (
                  <li key={key} className={`flex-1 truncate px-1 py-1 ${RIBBON_TONE[key]}`}>
                    {key === 'fast' ? t('storefront.fast') : t('product.freeShipping')}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <div className="flex flex-1 flex-col gap-1 p-3">
            {!shop && card.facts?.brand ? (
              <p
                className="truncate text-[0.7rem] font-bold uppercase tracking-widest text-muted-foreground"
                data-testid="product-card-brand"
              >
                {card.facts.brand}
              </p>
            ) : null}
            <h3
              className={`line-clamp-2 text-sm leading-snug ${highlights?.bold ? 'font-extrabold' : 'font-medium'}`}
              data-bold={highlights?.bold ? 'true' : undefined}
            >
              {shop ? (
                <>
                  <span className="font-extrabold" data-testid="listing-card-store">
                    {shop.name}
                  </span>
                  {shop.verified ? (
                    <>
                      {' '}
                      <VerifiedTick label={t('storefront.verified')} />
                    </>
                  ) : null}{' '}
                </>
              ) : null}
              <span>{card.title}</span>
            </h3>
            {shop && favorites > 0 ? (
              <p className="flex items-center gap-1 text-xs font-semibold text-danger">
                <HeartIcon />
                {t('product.favorites', { count: favorites })}
              </p>
            ) : null}
            {sold > 0 ? (
              <p className="text-xs font-semibold text-trust" data-testid="store-card-sold">
                {t('storefront.sold', { count: sold })}
              </p>
            ) : null}
            {shop && shop.rating !== null ? (
              <p className="flex items-center gap-1 text-xs" data-testid="store-card-rating">
                <span aria-hidden className="font-bold tabular-nums">
                  {t('storefront.ratingShort', { value: shop.rating })}
                </span>
                <Stars
                  rating={shop.rating}
                  label={t('storefront.rating', { value: shop.rating })}
                />
                <span aria-hidden className="text-muted-foreground">
                  {t('storefront.reviewCount', { count: shop.reviewCount })}
                </span>
              </p>
            ) : null}
            {percent !== null && card.previousPrice ? (
              <p className="flex items-center gap-1.5 text-xs" data-testid="store-card-drop">
                <span className="rounded bg-danger px-1.5 py-0.5 font-bold text-danger-foreground">
                  {t('storefront.drop', { percent })}
                </span>
                <span className="sr-only">{t('storefront.previousPrice')}</span>
                <s className="text-muted-foreground">{formatPrice(card.previousPrice, locale)}</s>
              </p>
            ) : null}
            {card.price ? (
              <p className="text-base font-extrabold text-price">
                {formatPrice(card.price, locale)}
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">{t('listing.noPrice')}</p>
            )}
            {!shop && card.store ? (
              <p
                className="flex items-center gap-1 text-xs font-medium text-muted-foreground"
                title={t('listing.store')}
              >
                <span className="truncate" data-testid="listing-card-store">
                  {card.store.name}
                </span>
                {card.store.verified ? <VerifiedTick label={t('storefront.verified')} /> : null}
              </p>
            ) : null}
            {bodyChips.length > 0 || card.facts?.size ? (
              <ul className="mt-auto flex flex-wrap gap-1 pt-1" data-testid="product-card-chips">
                {card.facts?.size ? (
                  <li className="rounded-full border border-border px-2 py-0.5 text-[0.7rem] font-medium">
                    {card.facts.size}
                  </li>
                ) : null}
                {bodyChips.map((chip) => (
                  <li
                    key={chip.key}
                    className={`rounded-full px-2 py-0.5 text-[0.7rem] font-medium ${CHIP_TONE[chip.key]}`}
                    data-chip={chip.key}
                  >
                    {chip.text}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </MorphLink>

        <div className="absolute right-2 top-2 flex items-center gap-1">
          {!shop && favorites > 0 ? (
            <span
              className="inline-flex h-7 items-center gap-1 rounded-full bg-card-solid/90 px-2 text-xs font-semibold tabular-nums shadow-sm"
              aria-label={t('product.favorites', { count: favorites })}
              title={t('product.favorites', { count: favorites })}
              data-testid="product-card-favorites"
            >
              {action ? null : <HeartIcon />}
              {formatNumber(favorites, locale)}
            </span>
          ) : null}
          {action}
        </div>

        {/*
          Hızlı bak: görselin sağ alt köşesinde, yalnızca fare olan cihazda; klavyeyle odaklanınca
          görünür. Ortada durmaz: kare kartta kartın ortasına basan ilanı açmalıdır.
        */}
        <div
          className={`pointer-events-none absolute inset-x-0 top-0 flex aspect-square items-end justify-end pr-2 ${
            ribbon.length > 0 ? 'pb-9' : 'pb-2'
          } [@media(hover:none)]:hidden`}
        >
          <div
            className={`opacity-0 transition duration-200 focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100 motion-safe:translate-y-2 motion-safe:focus-within:translate-y-0 motion-safe:group-hover:translate-y-0 ${motion}`}
          >
            <QuickLook card={card} chips={chips} locale={locale} />
          </div>
        </div>
      </article>
    </MorphScope>
  );
}
