import {
  BUDGET_SCALES,
  withoutStoreOnly,
  worldFromAnySlug,
  worldFromSlug,
  type WorldConfig,
} from '@argus/config';
import type { Metadata } from 'next';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound, permanentRedirect } from 'next/navigation';
import { DeliveryTicker } from '../../../../components/games/delivery-ticker';
import { GameCard } from '../../../../components/games/game-card';
import { GamesWorld } from '../../../../components/games/games-world';
import { GarageTeaser } from '../../../../components/garage/garage-teaser';
import { CardGrid, ListingCard } from '../../../../components/listing/listing-card';
import { MySizesStrip } from '../../../../components/sizes/my-sizes';
import { ProductCard } from '../../../../components/secondhand/product-card';
import { StoreToolbar } from '../../../../components/store/store-toolbar';
import { StoresWorld } from '../../../../components/store/stores-world';
import { BudgetFinder } from '../../../../components/world/budget-finder';
import { CategoryTiles } from '../../../../components/world/category-tiles';
import { MegaMenu } from '../../../../components/world/mega-menu';
import { RememberWorld } from '../../../../components/world/remember-world';
import { WorldStrip } from '../../../../components/world/world-strip';
import { serverEnv } from '../../../../env';
import { getPathname, Link } from '../../../../i18n/navigation';
import { routing } from '../../../../i18n/routing';
import type { RecentDelivery } from '../../../../lib/game-page';
import type { GameTile } from '../../../../lib/games';
import type { CategoryNode, SearchResult } from '../../../../lib/listing-api';
import { alternateLanguages } from '../../../../lib/listing-seo';
import { interleave, worldRoots } from '../../../../lib/worlds';
import { loadPageAds } from '../../../../server/ads';
import { loadBudget } from '../../../../server/budget';
import { pageContext } from '../../../../server/context';
import { recentDeliveriesPath } from '../../../../server/game-page';
import { cachedPublic, PUBLIC_TTL } from '../../../../server/public-cache';
import { loadCategoryTree } from '../../../../server/listings';
import { searchPathname } from '../../../../server/search-pages';
import { shareImage } from '../../../../server/share-image';

type Props = PageProps<'/[locale]/explore/[world]'>;

/** Kök başına gösterilen en yeni ilan sayısı. */
const PER_ROOT = 8;
/** Izgara şablonlu dünyada "İlanları Keşfet" kart sayısı (kökler karışık; giydirme c2). */
const DISCOVER = 20;
const STORES_COUNT = 12;

async function resolve(props: Props): Promise<WorldConfig> {
  const { locale, world } = await props.params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const found = worldFromSlug(world, locale);
  if (found) return found;
  // Dil seçici adresi eski dilin slug'ıyla açar: aynı dünyanın bu dildeki adresine yönlendirilir.
  const other = worldFromAnySlug(world);
  if (!other) notFound();
  permanentRedirect(
    getPathname({
      href: { pathname: '/explore/[world]', params: { world: other.slugs[locale] } },
      locale,
    }),
  );
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const world = await resolve(props);
  const { market, locale, config } = await pageContext();
  const t = await getTranslations(`web.worlds.${world.id}`);
  const base = serverEnv().siteUrls[market];
  const path = (l: typeof locale) =>
    getPathname({
      href: { pathname: '/explore/[world]', params: { world: world.slugs[l] } },
      locale: l,
    });
  return {
    title: t('name'),
    description: t('tagline'),
    alternates: {
      canonical: `${base}${path(locale)}`,
      languages: alternateLanguages(base, config.defaultLocale, path),
    },
    openGraph: {
      type: 'website',
      images: [shareImage(market, locale, { kind: 'world', id: world.id })],
    },
  };
}

/**
 * Dünya sayfası (giydirme a, ADR-0094): menü şeridi, kök kategori karoları ve sayıları, her kök
 * için en yeni ilanlar. Mağaza dünyası etkin mağazaların ilanlarını gösterir. Oyun
 * dünyası koyu temayla ve Tüm Oyunlar duvarıyla açılır (giydirme e1).
 */
export default async function WorldPage(props: Props) {
  const world = await resolve(props);
  setRequestLocale((await props.params).locale);
  const { market, locale, config } = await pageContext();
  const t = await getTranslations('web.worlds');
  const tree = await loadCategoryTree();
  const roots = worldRoots(world, tree);
  // Oyun dünyası tek kökten oluşur: başlık, tür şeridi ve afiş duvarı onun oyunlarıdır.
  const gameRoot = world.template === 'game' ? roots[0] : undefined;
  const [games, ads, deliveries] = gameRoot
    ? await Promise.all([
        cachedPublic<{ items: readonly GameTile[] }>('/v1/games', PUBLIC_TTL.discovery),
        loadPageAds('games', { digital: true, categoryId: gameRoot.id }),
        cachedPublic<{ items: readonly RecentDelivery[] }>(
          recentDeliveriesPath(),
          PUBLIC_TTL.discovery,
        ),
      ])
    : [null, null, null];
  const [counts, ...rows] = await Promise.all([
    cachedPublic<SearchResult>('/v1/search?size=1', PUBLIC_TTL.discovery),
    ...(world.storesOnly
      ? [
          cachedPublic<SearchResult>(
            `/v1/search?store=true&sort=newest&size=${STORES_COUNT}`,
            PUBLIC_TTL.discovery,
          ),
        ]
      : roots.map((root) =>
          cachedPublic<SearchResult>(
            `/v1/search?category=${root.id}&sort=newest&size=${
              world.template === 'grid' ? DISCOVER : PER_ROOT
            }`,
            PUBLIC_TTL.discovery,
          ),
        )),
  ]);
  const scales = BUDGET_SCALES[market];
  // Bütçe bulucu; yanıt alınamazsa sayfa onsuz açılır.
  const budget =
    world.template === 'table'
      ? await loadBudget(
          market,
          locale,
          { mode: 'buy', step: scales.buy.start },
          async <T,>(path: string) => {
            const result = await cachedPublic<T>(path, PUBLIC_TTL.discovery);
            return result.ok ? result.data : null;
          },
        )
      : null;
  const countOf = new Map(
    counts.ok ? counts.data.facets.categories.map((c) => [c.id, c.count]) : [],
  );
  const sections: { readonly root: CategoryNode | null; readonly result: SearchResult | null }[] =
    world.storesOnly
      ? [{ root: null, result: rows[0]?.ok ? rows[0].data : null }]
      : roots.map((root, i) => ({ root, result: rows[i]?.ok ? rows[i].data : null }));
  const empty = sections.every((s) => !s.result || s.result.items.length === 0);
  // Izgara şablonunda kökler ayrı bölüm değil: tek "İlanları Keşfet" ızgarasında karışık.
  const discover =
    world.template === 'grid'
      ? interleave(
          sections.map((section) => section.result?.items ?? []),
          DISCOVER,
        )
      : null;

  // Karolar: ilan dünyasında kökler, ızgara dünyasında (İkinci El) köklerin ilk seviyesi.
  const tile = (node: CategoryNode, path: readonly string[], count: number) => ({
    id: node.id,
    key: node.key,
    name: node.name,
    path,
    count: t('count', { count }),
    children: node.children,
  });
  const childCount = new Map(
    sections.flatMap((s) => s.result?.facets.categories ?? []).map((c) => [c.id, c.count]),
  );
  const tiles = discover
    ? withoutStoreOnly(roots).flatMap((root) =>
        root.children.map((child) =>
          tile(child, [root.slug, child.slug], childCount.get(child.id) ?? 0),
        ),
      )
    : roots.map((root) => tile(root, [root.slug], countOf.get(root.id) ?? 0));

  return (
    <div
      data-world={world.id}
      data-theme={world.theme === 'dark' ? 'dark' : undefined}
      className="min-h-full bg-transparent"
    >
      {world.template === 'store' ? (
        <StoreToolbar />
      ) : world.template === 'grid' ? (
        <MegaMenu roots={roots} label={t('strip')} />
      ) : gameRoot && ads ? (
        <GamesWorld
          root={gameRoot}
          games={games?.ok ? games.data.items : []}
          typeCounts={
            new Map((sections[0]?.result?.facets.categories ?? []).map((c) => [c.id, c.count]))
          }
          ads={ads}
          ticker={<DeliveryTicker items={deliveries?.ok ? deliveries.data.items : []} />}
          locale={locale}
          searchAction={searchPathname(locale)}
          title={t(`${world.id}.name`)}
          tagline={t(`${world.id}.tagline`)}
          stripLabel={t('strip')}
        />
      ) : (
        <WorldStrip roots={roots} label={t('strip')} />
      )}
      <div className="mx-auto flex max-w-7xl flex-col gap-10 px-4 py-8">
        {gameRoot ? null : (
          <header className="flex flex-col gap-1">
            <h1 className="text-3xl font-extrabold tracking-tight" data-testid="world-title">
              {t(`${world.id}.name`)}
            </h1>
            <p className="text-muted-foreground">{t(`${world.id}.tagline`)}</p>
          </header>
        )}

        {/* Mağazalarda kökler değil bölümler gösterilir (araç çubuğu ve karolar; giydirme d4). */}
        {roots.length > 0 && world.template !== 'store' && !gameRoot ? (
          <CategoryTiles testId="world-categories" even={discover !== null} items={tiles} />
        ) : null}

        {discover ? <MySizesStrip /> : null}

        {budget && budget.groups.length > 0 ? (
          <BudgetFinder scales={scales} currency={config.currency} initial={budget} />
        ) : null}

        {world.template === 'table' && config.garage.enabled ? <GarageTeaser /> : null}

        {world.template === 'store' ? (
          <>
            <StoresWorld latest={sections[0]?.result ?? null} />
            {empty ? (
              <p className="text-muted-foreground" data-testid="world-empty">
                {t('empty')}
              </p>
            ) : null}
          </>
        ) : discover && discover.length > 0 ? (
          <section aria-labelledby="world-discover" className="flex flex-col gap-4">
            <div className="flex flex-col gap-0.5">
              <h2 id="world-discover" className="text-2xl font-bold">
                {t('discover.title')}
              </h2>
              <p className="text-sm text-muted-foreground">{t('discover.subtitle')}</p>
            </div>
            <CardGrid testId="world-discover">
              {discover.map((card) => (
                <li key={card.id}>
                  <ProductCard card={card} locale={locale} />
                </li>
              ))}
            </CardGrid>
          </section>
        ) : empty ? (
          <p className="text-muted-foreground" data-testid="world-empty">
            {t('empty')}
          </p>
        ) : discover ? null : (
          sections.map(({ root, result }) =>
            result && result.items.length > 0 ? (
              <section
                key={root?.id ?? 'stores'}
                aria-labelledby={`world-${root?.id ?? 'stores'}`}
                className="flex flex-col gap-4"
              >
                <div className="flex items-end justify-between gap-2">
                  <h2 id={`world-${root?.id ?? 'stores'}`} className="text-xl font-bold">
                    {root ? root.name : t('stores.latest')}
                  </h2>
                  {root ? (
                    <Link
                      href={{ pathname: '/[...path]', params: { path: [root.slug] } }}
                      className="text-sm font-semibold text-primary hover:underline"
                    >
                      {t('all')}
                    </Link>
                  ) : null}
                </div>
                <CardGrid phoneRail>
                  {result.items.map((card) => (
                    <li key={card.id}>
                      {gameRoot ? (
                        <GameCard card={card} locale={locale} />
                      ) : (
                        <ListingCard card={card} locale={locale} />
                      )}
                    </li>
                  ))}
                </CardGrid>
              </section>
            ) : null,
          )
        )}
      </div>
      <RememberWorld id={world.id} />
    </div>
  );
}
