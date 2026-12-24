import { formatMoney, formatNumber } from '@argus/i18n';
import { listingSlugParam, type Locale } from '@argus/types';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Link } from '../../i18n/navigation';
import type { ListingCard } from '../../lib/listing-api';
import { hoverPhoto, productChips, type ProductChip } from '../../lib/product-card';
import { QuickLook } from './quick-look';

/** Çip tonları: durum sakin çerçeve, kargo bilgi mavisi, güvenli ödeme güven yeşili. */
const CHIP_TONE: Record<ProductChip['key'], string> = {
  condition: 'border border-border text-foreground',
  freeShipping: 'bg-info text-info-foreground',
  safePayment: 'bg-trust/15 text-trust',
};

function HeartIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" width={14} height={14} fill="currentColor">
      <path d="M12 21s-7.5-4.6-9.5-9.1C1.1 8.6 3.3 5 6.8 5c2 0 3.4 1.1 4.2 2.4h2C13.8 6.1 15.2 5 17.2 5c3.5 0 5.7 3.6 4.3 6.9C19.5 16.4 12 21 12 21z" />
    </svg>
  );
}

/**
 * Ürün kartı (giydirme c, dolap düzeni): 3:4 görsel, büyük harf marka, iki satır başlık, fiyat
 * ve çipler. Fare üstünde kart kalkar, ikinci fotoğrafa geçer (tek fotoğrafta yakınlaşır) ve
 * "Hızlı bak" düğmesi belirir. Dokunmatikte (`hover: none`) ve azaltılmış harekette efekt yok.
 * `action` (kalp) ile Hızlı bak kartın bağlantısının dışındadır: iç içe etkileşimli öğe olmaz.
 */
export async function ProductCard({
  card,
  locale,
  action,
  promoted = false,
}: {
  readonly card: ListingCard;
  readonly locale: Locale;
  readonly action?: ReactNode;
  readonly promoted?: boolean;
}) {
  const t = await getTranslations('web');
  const second = hoverPhoto(card);
  const chips = productChips(card, {
    freeShipping: t('product.freeShipping'),
    safePayment: t('listing.safePayment'),
  });
  const favorites = card.favoriteCount ?? 0;
  const highlights = card.highlights;
  const border = highlights?.frame
    ? 'border-2 border-accent'
    : 'border border-border hover:border-primary hover:ring-1 hover:ring-primary focus-within:border-primary focus-within:ring-1 focus-within:ring-primary';
  // Kalkış ve yakınlaşma yalnızca `motion-safe`: Tailwind 4'te `translate`/`scale` ayrı CSS
  // özellikleridir, `transform-none` onları durdurmaz.
  const motion = 'motion-reduce:transition-none';
  return (
    <article
      className={`group relative flex h-full flex-col overflow-hidden rounded-xl bg-card ${border} transition duration-200 motion-safe:hover:-translate-y-1 hover:shadow-xl hover:shadow-black/30 ${motion}`}
      data-frame={highlights?.frame ? 'true' : undefined}
      data-product-card
    >
      <Link
        href={{
          pathname: '/listing/[slug]',
          params: { slug: listingSlugParam(card.slug, card.id) },
        }}
        className="flex flex-1 flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        data-testid="listing-card"
      >
        <div className="relative aspect-[3/4] overflow-hidden bg-muted">
          {card.cover ? (
            // Depodaki 320 px küçük görsel; boyut sabit, yerleşim kaymaz.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={card.cover}
              alt=""
              width={320}
              height={427}
              loading="lazy"
              className={`h-full w-full object-cover transition duration-500 ${
                second ? 'group-hover:opacity-0' : 'motion-safe:group-hover:scale-105'
              } ${motion}`}
            />
          ) : null}
          {second ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={second}
              alt=""
              width={320}
              height={427}
              loading="lazy"
              className={`absolute inset-0 h-full w-full object-cover opacity-0 transition duration-500 group-hover:opacity-100 ${motion}`}
              data-testid="product-card-second"
            />
          ) : null}
          <div className="absolute left-2 top-2 flex flex-col items-start gap-1">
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
          </div>
        </div>
        <div className="flex flex-1 flex-col gap-1 p-3">
          {card.facts?.brand ? (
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
            {card.title}
          </h3>
          {card.price ? (
            <p className="text-base font-extrabold text-price">{formatMoney(card.price, locale)}</p>
          ) : (
            <p className="text-sm text-muted-foreground">{t('listing.noPrice')}</p>
          )}
          {card.store ? (
            <p
              className="truncate text-xs font-medium text-muted-foreground"
              data-testid="listing-card-store"
              title={t('listing.store')}
            >
              {card.store.name}
            </p>
          ) : null}
          {chips.length > 0 || card.facts?.size ? (
            <ul className="mt-auto flex flex-wrap gap-1 pt-1" data-testid="product-card-chips">
              {card.facts?.size ? (
                <li className="rounded-full border border-border px-2 py-0.5 text-[0.7rem] font-medium">
                  {card.facts.size}
                </li>
              ) : null}
              {chips.map((chip) => (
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
      </Link>

      <div className="absolute right-2 top-2 flex items-center gap-1">
        {favorites > 0 ? (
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

      {/* Hızlı bak: görselin altında, yalnızca fare olan cihazda; klavyeyle odaklanınca görünür. */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex aspect-[3/4] items-end justify-center pb-3 [@media(hover:none)]:hidden">
        <div
          className={`opacity-0 transition duration-200 focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100 motion-safe:translate-y-2 motion-safe:focus-within:translate-y-0 motion-safe:group-hover:translate-y-0 ${motion}`}
        >
          <QuickLook card={card} chips={chips} locale={locale} />
        </div>
      </div>
    </article>
  );
}
