import {
  categoryLanding,
  categoryLook,
  hasBodyParts,
  isStoreOnlyCategoryKey,
  sizeGuideFor,
  toolbarForCategoryKey,
} from '@argus/config';
import { Card } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound, redirect } from 'next/navigation';
import type { CSSProperties } from 'react';
import { AdArea, AdPopupArea, AdRails } from '../../../components/ads/ad-area';
import { DigitalShowcase } from '../../../components/ads/digital-showcase';
import { DigitalHero } from '../../../components/games/digital-hero';
import { GameHub } from '../../../components/games/game-hub';
import { GameTools } from '../../../components/games/game-tools';
import { TiltArea } from '../../../components/games/tilt-area';
import { PropertyHero } from '../../../components/property/property-hero';
import { IndexTeaser } from '../../../components/property-index/index-teaser';
import { ActiveFilters } from '../../../components/search/active-filters';
import { BrandWall } from '../../../components/search/brand-wall';
import { CategoryShowcase } from '../../../components/search/category-showcase';
import { CategoryTree } from '../../../components/search/category-tree';
import { SearchShell } from '../../../components/search/search-shell';
import { SearchToolbar } from '../../../components/search/search-toolbar';
import { SellerTabs } from '../../../components/search/seller-tabs';
import { VehicleFinder } from '../../../components/search/vehicle-finder';
import { MySizesStrip, MySizesToggle } from '../../../components/sizes/my-sizes';
import { StoreToolbar } from '../../../components/store/store-toolbar';
import { serverEnv } from '../../../env';
import { Link } from '../../../i18n/navigation';
import { withAttribute } from '../../../lib/active-filters';
import { finderCategories, isLanding } from '../../../lib/category-landing';
import { storeBreadcrumb } from '../../../lib/departments';
import { isStoreSearch } from '../../../lib/store-card';
import { storesWorldSlug } from '../../../lib/worlds';
import { isDigitalKey } from '../../../lib/ads';
import { categoryGames, hueOf, posterStyle, type GameTile } from '../../../lib/games';
import { usesProductCard } from '../../../lib/product-card';
import type { CategoryNode } from '../../../lib/listing-api';
import { alternateLanguages } from '../../../lib/listing-seo';
import { encodeSearch, pathAttributes, type SearchState } from '../../../lib/search-url';
import { loadPageAds } from '../../../server/ads';
import { pageContext } from '../../../server/context';
import { gameOfPage, loadGamePage } from '../../../server/game-page';
import { cachedPublic, PUBLIC_TTL } from '../../../server/public-cache';
import { loadCategorySchema, loadCategoryTree } from '../../../server/listings';
import { shareImage } from '../../../server/share-image';
import {
  categoryPathname,
  loadCategorySearch,
  loadChainStep,
  loadOptionLabels,
} from '../../../server/search-pages';

type Props = PageProps<'/[locale]/[...path]'>;

/** Dijital kategorinin girişindeki afiş sayısı. */
const POSTERS = 12;

/** Kategori ve bütün alt kategorileri. */
const allNodes = (node: CategoryNode): CategoryNode[] => [node, ...node.children.flatMap(allNodes)];

async function load({ params, searchParams }: Props) {
  const { path } = await params;
  return loadCategorySearch(path.join('/'), JSON.stringify(await searchParams));
}

/**
 * Yalnızca kategori, marka, seri, model ve sayfa numarası dizine girer; diğer süzgeçli adresler
 * `noindex, follow` (sonsuz süzgeç birleşimi dizini şişirmesin).
 */
const indexable = (query: Record<string, unknown>) =>
  Object.keys(query).every((key) => key === 'page');

export async function generateMetadata(props: Props): Promise<Metadata> {
  const data = await load(props);
  if (data.kind !== 'ok') return {};
  const { market, locale, config } = await pageContext();
  const t = await getTranslations('web.search');
  const base = serverEnv().siteUrls[market];
  const { labels } = data;
  const name = data.category.name;
  // Oyun sayfası (giydirme e2): kendi başlığı; ilanı olmayan oyun dizine girmez.
  const game = gameOfPage(data, config);
  const tGame = await getTranslations('web.games.page');
  const title =
    game && data.basePath.length === 1
      ? tGame('metaTitle', { game: labels.join(' ') })
      : labels.length > 0
        ? t('filteredTitle', { filter: labels.join(' '), category: name })
        : name;
  // Oyun başlığı zaten cümledir; açıklamaya yalnızca oyunun adı girer.
  const subject = game && data.basePath.length === 1 ? labels.join(' ') : title;
  const index =
    indexable(data.query) && !(game && data.result.ok && data.result.data.total.value === 0);
  const page = typeof data.query.page === 'string' ? { page: data.query.page } : undefined;
  const extra = data.path.slice(data.basePath.length);
  const pathFor = (l: typeof locale) => {
    const localized = data.category.paths[l];
    return localized ? categoryPathname(l, [...localized, ...extra]) : null;
  };
  return {
    title,
    description: t('metaDescription', { name: subject }),
    alternates: {
      canonical: `${base}${categoryPathname(locale, data.path, page)}`,
      ...(index ? { languages: alternateLanguages(base, config.defaultLocale, pathFor) } : {}),
    },
    openGraph: {
      type: 'website',
      images: [shareImage(market, locale, { kind: 'category', key: data.category.key })],
    },
    ...(index ? {} : { robots: { index: false, follow: true } }),
  };
}

/**
 * Kategori sayfası (Faz 3c, ADR-0021): kökte kategori yolu, tek seçili marka, seri ve model yolda.
 * İlanlar arama motorundan; süzgeçler kategorinin alanlarından.
 */
export default async function CategorySearchPage(props: Props) {
  const data = await load(props);
  if (data.kind === 'notFound') notFound();
  if (data.kind === 'redirect') redirect(data.href);
  const { market, locale, config } = await pageContext();
  const t = await getTranslations('web.search');
  const { category, attributes, state, labels, basePath, result, hrefFor } = data;

  // Alt kategoriye geçerken metin ve genel süzgeçler kalır; alan süzgeçleri ve sayfa düşer.
  const { page: _page, view: _view, categoryId: _category, ...generic } = state;
  const keep: SearchState = { ...generic, attributes: {} };
  const keepQuery = encodeSearch(keep, { currency: config.currency, locale }).query;
  // Oyun sayfası (giydirme e2, ADR-0107): tür değişirken oyun yolda kalır.
  const game = gameOfPage(data, config);
  const gamePage = game ? await loadGamePage(data, game, locale, config) : null;
  const categories = (result.ok ? result.data.facets.categories : []).map((child) => ({
    id: child.id,
    name: child.name,
    count: child.count,
    href: categoryPathname(
      locale,
      [...basePath, child.slug, ...(gamePage ? [gamePage.game.value] : [])],
      keepQuery,
    ),
  }));
  // Renkli alt kategori satırı (görsel 1). Emlak kökünün panosunda ve oyun sayfasında türler zaten
  // karo olarak durur; satır orada tekrar etmez.
  const keys = new Map((await loadCategoryTree()).flatMap(allNodes).map((n) => [n.id, n.key]));
  const showcased =
    gamePage !== null || (isLanding(state) && !!categoryLanding(category.key)?.panel);
  const subcategories = showcased
    ? []
    : categories.map((child) => ({ ...child, key: keys.get(child.id) ?? category.key }));
  const breadcrumbPath = (index: number) => basePath.slice(0, index + 1);
  // Dijital bölümün (e-pin/oyun) kendi reklam yerleri ve vitrini var (ADR-0059).
  const digital = isDigitalKey(category.key, config.ads.digitalRoot);
  const ads = await loadPageAds('category', { digital, categoryId: category.id });
  const firstPage = (state.page ?? 1) === 1;
  // Mağaza görünümü (giydirme d4): araç çubuğu, mağaza kartları ve "Mağazalar" altındaki yol.
  const storeView =
    !digital &&
    (isStoreSearch(state) ||
      category.breadcrumb.some((crumb) => isStoreOnlyCategoryKey(crumb.key)));
  const storeQuery = state.store ? { store: '1' } : undefined;
  const crumbs = storeView
    ? storeBreadcrumb(category.key, category.breadcrumb)
    : category.breadcrumb.map((crumb, depth) => ({ crumb, depth }));
  const clearQuery = {
    ...(state.q ? { q: state.q } : {}),
    ...(state.like ? { like: state.like } : {}),
    ...storeQuery,
  };
  const tWeb = await getTranslations('web');
  const clearHref = categoryPathname(locale, basePath, clearQuery);

  // Vasıta gibi araç çubuklu dünyalar (giydirme b3): marka → seri → model basamakları, çubuk,
  // satıcı sekmeleri. Mağaza görünümünün kendi çubuğu var.
  const toolbar = storeView ? null : toolbarForCategoryKey(category.key);
  const chain = pathAttributes(attributes);
  const step = toolbar ? await loadChainStep(data) : null;
  // Yoldaki basamaklar: birine basınca altındakiler kalkar, km gibi süzgeçler kalır.
  const steps = labels.map((name, index) => {
    const below = chain[index + 1];
    return {
      id: chain[index]!.key,
      name,
      href: hrefFor(below ? withAttribute(state, attributes, below.key, {}) : state),
    };
  });
  const root = chain[0];
  const trail = [
    ...category.breadcrumb.map((crumb, depth) => ({
      id: crumb.id,
      name: crumb.name,
      href:
        depth === category.breadcrumb.length - 1 && root
          ? hrefFor(withAttribute(state, attributes, root.key, {}))
          : categoryPathname(locale, breadcrumbPath(depth), keepQuery),
    })),
    ...steps,
  ];
  const branches =
    categories.length > 0
      ? categories
      : (step?.items ?? [])
          .filter((item) => item.count > 0)
          .map(({ value, label, count, href }) => ({ id: value, name: label, count, href }));
  const year = Number(
    new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: config.timeZone }).format(
      new Date(),
    ),
  );
  const labelOf = toolbar ? await loadOptionLabels(data) : new Map<string, string>();

  // Kök kategorinin girişi (giydirme b3): araç seçicisi, vitrin ve ilgili kategoriler.
  const landing = !storeView && isLanding(state) ? categoryLanding(category.key) : null;
  const roots = landing ? await loadCategoryTree() : [];
  const node = roots.find((n) => n.key === category.key);
  const finder =
    landing && node
      ? finderCategories(landing, node, new Map(categories.map((c) => [c.id, c.count])), (child) =>
          categoryPathname(locale, [...basePath, child.slug]),
        )
      : [];
  const finderSchema = finder[0] ? await loadCategorySchema(finder[0].id) : null;
  const related = (landing?.related ?? []).flatMap((key) => roots.find((n) => n.key === key) ?? []);

  // Dijital bölümün bağlantılı süzgeç ve sıralama satırları (giydirme e2).
  const gameTools = digital ? (
    <GameTools
      state={state}
      attributes={attributes}
      facets={result.ok ? result.data.facets : null}
      hrefFor={hrefFor}
      locale={locale}
    />
  ) : null;
  const breadcrumb = (
    <nav aria-label={t('breadcrumb')} className="text-sm text-muted-foreground">
      <ol className="flex flex-wrap gap-1">
        {storeView ? (
          <li>
            <Link
              href={{
                pathname: '/explore/[world]',
                params: { world: storesWorldSlug(locale) },
              }}
              className="hover:underline"
            >
              {tWeb('worlds.stores.name')}
            </Link>
          </li>
        ) : null}
        {crumbs.map(({ crumb, depth }, index) => (
          <li key={crumb.id} className="flex gap-1">
            {index > 0 || storeView ? <span aria-hidden>›</span> : null}
            <a
              href={categoryPathname(locale, breadcrumbPath(depth), storeQuery)}
              className="hover:underline"
            >
              {crumb.name}
            </a>
          </li>
        ))}
        {steps.map((item) => (
          <li key={item.id} className="flex gap-1">
            <span aria-hidden>›</span>
            <a href={item.href} className="hover:underline">
              {item.name}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );

  // Oyun seçilmemiş dijital sayfada (görsel 2) türün oyunlarının afişleri.
  const games =
    digital && !gamePage && isLanding(state)
      ? await cachedPublic<{ items: readonly GameTile[] }>('/v1/games', PUBLIC_TTL.discovery)
      : null;
  const type = category.breadcrumb[1]?.name ?? null;
  const posters = categoryGames(games?.ok ? games.data.items : [], type, POSTERS).map((item) => ({
    game: item,
    path: [
      ...basePath.slice(0, type && item.categories.includes(type) ? basePath.length : 1),
      item.value,
    ],
  }));
  const shell = (
    <SearchShell
      bodyChips={hasBodyParts(category.key)}
      productCards={usesProductCard(category.key)}
      storeView={storeView}
      gameCards={digital}
      top={
        digital ? <AdArea ads={ads} slot="DIGITAL_TOP" /> : <AdArea ads={ads} slot="CATEGORY_TOP" />
      }
      beforeResults={
        digital && firstPage ? (
          <>
            <AdArea ads={ads} slot="DIGITAL_SQUARE_ABOVE" />
            {gamePage ? null : <DigitalShowcase categoryId={category.id} />}
            <AdArea ads={ads} slot="DIGITAL_SQUARE_BELOW" />
            {gameTools}
          </>
        ) : gameTools ? (
          gameTools
        ) : toolbar ? (
          <div className="contents">
            {landing?.panel && node ? (
              <PropertyHero
                config={landing.panel}
                root={node}
                initialTab={state.tab}
                hrefOf={(tab) => hrefFor({ ...state, tab })}
              />
            ) : null}
            {landing?.panel ? <IndexTeaser locale={locale} /> : null}
            {landing?.finder && finderSchema ? (
              <VehicleFinder
                categories={finder}
                schema={finderSchema}
                optionKey={landing.finder.option}
                rangeKey={landing.finder.range}
                year={year}
                locale={locale}
              />
            ) : null}
            {landing ? (
              <CategoryShowcase
                categoryId={category.id}
                name={category.name}
                size={landing.showcaseSize}
                locale={locale}
              />
            ) : null}
            {step && firstPage && step.items.some((item) => step.first || item.count > 0) ? (
              <BrandWall
                // Marka seçilince arama kutusu seriler için temiz başlar.
                key={step.attribute.key}
                name={step.attribute.name}
                items={step.items}
                plate={step.first ? market : null}
              />
            ) : null}
            {result.ok ? (
              <SearchToolbar
                config={toolbar}
                state={state}
                attributes={attributes}
                facets={result.data.facets}
                total={result.data.total}
                labels={labelOf}
                hrefFor={hrefFor}
                currency={config.currency}
                locale={locale}
                year={year}
              />
            ) : null}
            <ActiveFilters
              state={state}
              attributes={attributes}
              facets={result.ok ? result.data.facets : null}
              labels={labelOf}
              hrefFor={hrefFor}
              clearHref={clearHref}
              currency={config.currency}
              locale={locale}
            />
            <SellerTabs state={state} hrefFor={hrefFor} businessSeller={toolbar.businessSeller} />
          </div>
        ) : sizeGuideFor(category.key) ? (
          <MySizesToggle
            categoryKey={category.key}
            state={state}
            attributes={attributes}
            hrefFor={hrefFor}
          />
        ) : (
          <MySizesStrip under={category.key} store={storeView} />
        )
      }
      tree={
        toolbar ? (
          <>
            <CategoryTree trail={trail} branches={branches} locale={locale} />
            {related.length > 0 ? (
              <Card className="flex flex-col gap-1 p-3" data-testid="related-categories">
                <h2 className="text-sm font-semibold">{t('finder.related')}</h2>
                {related.map((item) => (
                  <a
                    key={item.id}
                    href={categoryPathname(locale, [item.slug])}
                    className="rounded-md py-1 text-sm hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {item.name}
                  </a>
                ))}
              </Card>
            ) : null}
          </>
        ) : undefined
      }
      chainKeys={toolbar ? new Set(chain.map((a) => a.key)) : undefined}
      subcategories={subcategories}
      heading={
        gamePage ? null : digital ? (
          <DigitalHero
            breadcrumb={breadcrumb}
            categoryKey={category.key}
            title={labels.length > 0 ? labels.join(' ') : category.name}
            games={posters}
            locale={locale}
          />
        ) : (
          <div className="flex flex-col gap-2">
            {breadcrumb}
            <h1 className="text-3xl font-bold" data-testid="category-title">
              {labels.length > 0 ? labels.join(' ') : category.name}
            </h1>
          </div>
        )
      }
      categories={categories}
      state={state}
      attributes={attributes}
      result={result}
      hrefFor={hrefFor}
      action={categoryPathname(locale, basePath)}
      clearHref={clearHref}
      here={hrefFor(state)}
      saveName={labels.length > 0 ? `${labels.join(' ')} – ${category.name}` : category.name}
    />
  );
  if (digital) {
    // Zemin oyunun ya da kategorinin renginde (giydirme e2, görsel 2): dünya sayfası gibi koyu.
    const ambient = {
      '--ambient-hue': gamePage
        ? posterStyle(gamePage.game.value).vars['--gp-hue']
        : String(hueOf(categoryLook(category.key).tint)),
    };
    return (
      <div
        data-theme="dark"
        data-world="games"
        className="min-h-full bg-transparent"
        style={ambient as CSSProperties}
      >
        <TiltArea className="games-world">
          {gamePage ? <GameHub page={gamePage} locale={locale} /> : null}
          <AdRails ads={ads} place="digital">
            {shell}
          </AdRails>
        </TiltArea>
        <AdPopupArea ads={ads} />
      </div>
    );
  }
  return (
    <>
      {storeView ? <StoreToolbar state={state} /> : null}
      {shell}
      <AdPopupArea ads={ads} />
    </>
  );
}
