import { HERO_THEMES, WORLDS, type HeroSlide, type WorldId } from '@argus/config';
import { formatPrice } from '@argus/i18n';
import { buttonVariants, cn } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import type { CSSProperties } from 'react';
import { getPathname } from '../../i18n/navigation';
import { HERO_PRODUCTS, shownSlides, type HeroProducts } from '../../lib/hero';
import type { ListingCard } from '../../lib/listing-api';
import { dropPercent } from '../../lib/store-card';
import { pageContext } from '../../server/context';
import { storeSearchHref } from '../../server/departments';
import { Glyph } from './glyph';
import { HeroCarousel } from './hero-carousel';

/** Afişin yanında duran ürün kartı sayısı. */
const CARDS = 3;

async function hrefOf(slide: HeroSlide): Promise<string> {
  const { locale } = await pageContext();
  const world = (id: WorldId) =>
    getPathname({
      href: {
        pathname: '/explore/[world]',
        params: { world: WORLDS.find((w) => w.id === id)!.slugs[locale] },
      },
      locale,
    });
  switch (slide.target) {
    case 'STORES':
      return world('stores');
    case 'PRICE_DROPS':
      return storeSearchHref({ priceDrop: true });
    case 'BEST_SELLERS':
      return storeSearchHref({ sort: 'bestselling' });
    case 'CLASSIFIEDS':
      return world('classifieds');
    case 'SECONDHAND':
      return world('secondhand');
    case 'GAMES':
      return world('games');
    case 'SELL':
      return getPathname({ href: '/post-listing', locale });
    case 'SAFETY':
      return getPathname({ href: '/safe-shopping', locale });
    case 'CUSTOM':
      return slide.path ?? getPathname({ href: '/', locale });
  }
}

/**
 * Ana sayfanın kayan afişi (vitrin 1, ADR-0115). Sıra, tema, hedef ve metin market ayarından
 * gelir; yandaki ürünler afişin götürdüğü dünyanın son ilanlarıdır (süs: bağlantı ve okunacak
 * metin yalnızca solda). Yükseklik sabittir, sayfa açılırken yer değiştirmez.
 */
export async function HomeHero({
  products,
}: {
  readonly products: Readonly<Partial<Record<HeroProducts, readonly ListingCard[]>>>;
}) {
  const t = await getTranslations('web.hero');
  const tStore = await getTranslations('web.storefront');
  const { locale, config } = await pageContext();
  const slides = shownSlides(config.homeHero, locale, config.defaultLocale, (id) => ({
    title: t(`slides.${id}.title`),
    body: t(`slides.${id}.body`),
    cta: t(`slides.${id}.cta`),
  }));
  if (slides.length === 0) return null;
  const hrefs = await Promise.all(slides.map(({ slide }) => hrefOf(slide)));
  return (
    <HeroCarousel
      label={t('label')}
      count={slides.length}
      seconds={config.homeHero.autoplaySeconds}
    >
      {slides.map(({ slide, text }, i) => {
        const theme = HERO_THEMES[slide.theme];
        const source = HERO_PRODUCTS[slide.target];
        const cards = (source ? (products[source] ?? []) : [])
          .filter((card) => card.cover)
          .slice(0, CARDS);
        return (
          <li
            key={slide.id}
            aria-roledescription={t('slideRole')}
            aria-label={t('position', { index: i + 1, total: slides.length })}
            className="hero-slide relative isolate flex w-full shrink-0 snap-start overflow-hidden text-white"
            style={
              {
                '--hero-from': theme.from,
                '--hero-to': theme.to,
                '--hero-glow': theme.glow,
              } as CSSProperties
            }
            data-testid={`hero-slide-${slide.id}`}
          >
            <div className="relative z-10 flex w-full flex-col items-start justify-center gap-3 px-5 pb-16 pt-6 sm:gap-4 sm:px-10 md:w-[56%]">
              <h2 className="text-balance text-3xl font-black leading-[1.08] tracking-tight sm:text-4xl lg:text-5xl">
                {text.title}
              </h2>
              <p className="max-w-md text-pretty text-sm text-white/85 sm:text-lg">{text.body}</p>
              <a
                href={hrefs[i]}
                className={cn(buttonVariants({ size: 'lg' }), 'mt-1 font-bold shadow-lg')}
                data-testid="hero-cta"
              >
                {text.cta}
              </a>
            </div>
            <div aria-hidden className="hero-art">
              {cards.length > 0 ? (
                cards.map((card, n) => {
                  const percent = dropPercent(card);
                  return (
                    <span key={card.id} className="hero-card" data-place={n}>
                      {/* Depodaki 320 px küçük görsel. */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={card.cover!}
                        alt=""
                        width={320}
                        height={320}
                        loading={i === 0 ? 'eager' : 'lazy'}
                      />
                      {percent ? <em>{tStore('drop', { percent })}</em> : null}
                      {card.price ? <b>{formatPrice(card.price, locale)}</b> : null}
                    </span>
                  );
                })
              ) : (
                <Glyph name="shield" strokeWidth={0.9} className="hero-glyph" />
              )}
            </div>
          </li>
        );
      })}
    </HeroCarousel>
  );
}
