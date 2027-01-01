import { OUTFIT_STYLES, WORLDS, type OutfitStyle } from '@argus/config';
import { buttonVariants, cn } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { OutfitStudio } from '../../../components/outfits/outfit-studio';
import { serverEnv } from '../../../env';
import { getPathname, Link } from '../../../i18n/navigation';
import { alternateLanguages } from '../../../lib/listing-seo';
import { outfitState } from '../../../lib/outfits';
import { pageContext } from '../../../server/context';
import { loadMultiBuyShelf } from '../../../server/multi-buy';
import { loadOutfitRails } from '../../../server/outfits';
import { shareImage } from '../../../server/share-image';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.outfits');
  const { market, locale, config } = await pageContext();
  const base = serverEnv().siteUrls[market];
  const path = (l: typeof locale) => getPathname({ href: '/outfit', locale: l });
  return {
    title: t('title'),
    description: t('lead'),
    alternates: {
      canonical: `${base}${path(locale)}`,
      languages: alternateLanguages(base, config.defaultLocale, path),
    },
    openGraph: {
      type: 'website',
      images: [shareImage(market, locale, { kind: 'world', id: 'stores' })],
    },
  };
}

/** Kombin yap (ADR-0145): mağaza ürünlerinden üst, alt, ayakkabı, dış giyim ve çanta. */
export default async function OutfitPage({ searchParams }: PageProps<'/[locale]/outfit'>) {
  const { market, locale, config } = await pageContext();
  const state = outfitState(await searchParams);
  const [t, rails, offers] = await Promise.all([
    getTranslations('web.outfits'),
    loadOutfitRails(state.style, state.picks),
    loadMultiBuyShelf(),
  ]);
  // Bağlantıdaki ürün rafın başındadır; kalmamışsa yerine en beğenilen gelir.
  const picks = Object.fromEntries(rails.map(({ slot, products }) => [slot, products[0]!.id]));
  const stores = {
    pathname: '/explore/[world]' as const,
    params: { world: WORLDS.find(({ id }) => id === 'stores')!.slugs[locale] },
  };
  const styleHref = (style: OutfitStyle) => ({
    pathname: '/outfit' as const,
    query: { for: style },
  });

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-8 sm:py-10">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex max-w-2xl flex-col gap-2">
          <h1 className="text-balance text-4xl font-black tracking-tight sm:text-5xl">
            {t('title')}
          </h1>
          <p className="text-pretty text-muted-foreground sm:text-lg">{t('lead')}</p>
        </div>
        <nav aria-label={t('style')}>
          <ul className="flex gap-2">
            {OUTFIT_STYLES.map((style) => (
              <li key={style}>
                <Link
                  href={styleHref(style)}
                  aria-current={style === state.style ? 'page' : undefined}
                  className={cn(
                    'inline-flex min-h-11 items-center rounded-full border px-5 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    style === state.style
                      ? 'border-foreground bg-foreground text-background'
                      : 'border-border bg-card hover:border-foreground',
                  )}
                  data-testid={`outfit-style-${style}`}
                >
                  {t(`styles.${style}`)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      {rails.length > 1 ? (
        <OutfitStudio
          key={state.style}
          rails={rails}
          initial={{ ...state, picks }}
          offers={offers}
          pageUrl={`${serverEnv().siteUrls[market]}${getPathname({ href: '/outfit', locale })}`}
          canAsk={config.boards.enabled}
          locale={locale}
        />
      ) : (
        <div
          className="flex flex-col items-start gap-4 rounded-2xl border border-border bg-card p-6"
          data-testid="outfit-empty"
        >
          <p>{t('empty')}</p>
          <Link href={stores} className={buttonVariants({ variant: 'outline' })}>
            {t('emptyCta')}
          </Link>
        </div>
      )}
    </div>
  );
}
