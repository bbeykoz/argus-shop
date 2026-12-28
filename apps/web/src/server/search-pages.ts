import type { Locale } from '@argus/types';
import { cache } from 'react';
import { getPathname } from '../i18n/navigation';
import type { CategoryPage, FacetView, SearchResult } from '../lib/listing-api';
import { withAttribute } from '../lib/active-filters';
import { settleChain } from '../lib/attribute-chain';
import { filterAttributes } from '../lib/filter-attributes';
import { nextInChain, pickerItems, type PickerItem } from '../lib/chain-picker';
import { optionLabels } from '../lib/option-labels';
import {
  apiAttributeFilters,
  decodeSearch,
  encodeSearch,
  pathAttributes,
  type FilterAttribute,
  type QueryInput,
  type SearchState,
} from '../lib/search-url';
import type { ApiResult } from './api';
import { pageContext } from './context';
import { loadAttributeOptions, loadCategoryPage, loadCategorySchema } from './listings';
import {
  categoryTrailById,
  loadSearch,
  placeFromForm,
  resolveCategoryPath,
  sameQuery,
} from './search';

/** Bir kategori yolunun (kök adres parçaları) sayfa adresi. */
export function categoryPathname(
  locale: Locale,
  path: readonly string[],
  query?: Record<string, string | string[]>,
): string {
  return getPathname({
    href: { pathname: '/[...path]', params: { path: [...path] }, ...(query ? { query } : {}) },
    locale,
  });
}

export function searchPathname(locale: Locale, query?: Record<string, string | string[]>): string {
  return getPathname({ href: { pathname: '/search', ...(query ? { query } : {}) }, locale });
}

export type CategorySearch =
  | { readonly kind: 'notFound' }
  | { readonly kind: 'redirect'; readonly href: string }
  | {
      readonly kind: 'ok';
      readonly category: CategoryPage;
      readonly attributes: readonly FilterAttribute[];
      readonly state: SearchState;
      /** Yoldaki marka, seri ve model etiketleri. */
      readonly labels: readonly string[];
      /** Kategorinin kendi yolu (marka, seri ve model hariç). */
      readonly basePath: readonly string[];
      /** Sayfanın düzgün yolu ve sorgusu. */
      readonly path: readonly string[];
      readonly query: Record<string, string | string[]>;
      readonly result: ApiResult<SearchResult>;
      /** Durumdan sayfa adresi (süzgeç bağlantıları, sayfalar). */
      readonly hrefFor: (state: SearchState) => string;
    };

/** Formdan gelen il/ilçe seçimini tek `place` parametresine indirir. */
async function normalizePlace(query: QueryInput): Promise<QueryInput> {
  if (query.district === undefined) return query;
  const place = await placeFromForm(query);
  const { district: _district, place: _place, ...rest } = query;
  return { ...rest, ...(place ? { place } : {}) };
}

/**
 * Kategori sayfasının verisi (sayfa ve üst bilgi ortak, istek başına bir kez). Adres düzgün
 * değilse yönlendirme döner: boş parametreler, tek marka sorguda, eski kategori yolu.
 */
export const loadCategorySearch = cache(
  async (joinedPath: string, queryJson: string): Promise<CategorySearch> => {
    const { locale, config } = await pageContext();
    const query = JSON.parse(queryJson) as QueryInput;
    const resolved = await resolveCategoryPath(joinedPath);
    if (!resolved) return { kind: 'notFound' };
    const category = await loadCategoryPage(resolved.trail.at(-1)!.slug);
    if (!category) return { kind: 'notFound' };
    const schema = await loadCategorySchema(category.id);
    const attributes = filterAttributes(schema);
    const decoded = decodeSearch({
      query: await normalizePlace(query),
      segments: resolved.rest,
      categoryId: category.id,
      attributes,
      currency: config.currency,
      locale,
    });
    if (!decoded) return { kind: 'notFound' };
    const settled = await settleChain({
      chain: pathAttributes(attributes),
      filters: decoded.attributes,
      inPath: resolved.rest.length,
      optionsOf: (key, parent) => loadAttributeOptions(category.id, key, parent, schema),
    });
    if (!settled) return { kind: 'notFound' };
    const state: SearchState = { ...decoded, attributes: settled.filters };

    const basePath = category.paths[locale] ?? resolved.trail.map((n) => n.slug);
    const hrefFor = (next: SearchState) => {
      const encoded = encodeSearch(next, { attributes, currency: config.currency, locale });
      return categoryPathname(locale, [...basePath, ...encoded.segments], encoded.query);
    };
    const encoded = encodeSearch(state, { attributes, currency: config.currency, locale });
    const path = [...basePath, ...encoded.segments];
    if (path.join('/') !== joinedPath || !sameQuery(query, encoded.query)) {
      return { kind: 'redirect', href: hrefFor(state) };
    }
    return {
      kind: 'ok',
      category,
      attributes,
      state,
      labels: settled.labels,
      basePath,
      path,
      query: encoded.query,
      result: await loadSearch(state),
      hrefFor,
    };
  },
);

/** Kategori sayfasında sıradaki adım (marka, seri ya da model) ve sayılı seçenekleri. */
export async function loadChainStep(data: Extract<CategorySearch, { kind: 'ok' }>): Promise<{
  readonly attribute: FilterAttribute;
  /** Zincirin başı (marka) mı? */
  readonly first: boolean;
  readonly items: readonly PickerItem[];
} | null> {
  const { attributes, state, category, result, hrefFor } = data;
  const attribute = nextInChain(pathAttributes(attributes), state);
  if (!attribute) return null;
  const parent = attribute.dependsOn && state.attributes[attribute.dependsOn]?.values?.[0];
  const options = await loadAttributeOptions(
    category.id,
    attribute.key,
    parent ?? null,
    await loadCategorySchema(category.id),
  );
  const items = pickerItems(attribute, options, result.ok ? result.data.facets : null, (value) =>
    hrefFor(withAttribute(state, attributes, attribute.key, { values: [value] })),
  );
  return { attribute, first: !attribute.dependsOn, items };
}

/** Seçili seçeneklerin adları; sonuçta ilanı olmayanlar için katalog listesine bakılır. */
export async function loadOptionLabels(data: Extract<CategorySearch, { kind: 'ok' }>) {
  const { attributes, state, category, result } = data;
  const schema = await loadCategorySchema(category.id);
  return optionLabels({
    attributes,
    filters: state.attributes,
    facets: result.ok ? result.data.facets : null,
    optionsOf: (key, parent) => loadAttributeOptions(category.id, key, parent, schema),
  });
}

async function focusRedirect(query: QueryInput): Promise<string | null> {
  if (typeof query.in !== 'string') return null;
  const { locale, config } = await pageContext();
  const trail = await categoryTrailById(query.in);
  const category = trail.length > 0 ? await loadCategoryPage(trail.at(-1)!.slug) : null;
  if (!category) return null;
  const attributes = filterAttributes(await loadCategorySchema(category.id));
  const options = { attributes, currency: config.currency, locale };
  const state = decodeSearch({ query, categoryId: category.id, ...options })!;
  if (Object.keys(state.attributes).length === 0) return null;
  const encoded = encodeSearch(state, options);
  const basePath = category.paths[locale] ?? trail.map((n) => n.slug);
  return categoryPathname(locale, [...basePath, ...encoded.segments], encoded.query);
}

/** Arama sayfasında gösterilen kategori süzgeçleri. */
export interface SearchFocus {
  readonly id: string;
  readonly name: string;
  readonly attributes: readonly FilterAttribute[];
  readonly facets: readonly FacetView[];
}

/**
 * Metin araması tek kategoride toplanıyorsa ("telefon") o kategorinin süzgeçleri ve sayıları;
 * yoksa ya da okunamazsa null (arama sayfası genel süzgeçlerle çalışır).
 */
export async function loadSearchFocus(
  state: SearchState,
  result: ApiResult<SearchResult>,
): Promise<SearchFocus | null> {
  const focus = result.ok ? result.data.facets.focus : undefined;
  if (!focus) return null;
  const { page: _page, ...rest } = state;
  const [schema, counted] = await Promise.all([
    loadCategorySchema(focus.id),
    loadSearch({ ...rest, categoryId: focus.id }),
  ]);
  const attributes = filterAttributes(schema);
  if (!counted.ok || attributes.length === 0) return null;
  return { ...focus, attributes, facets: counted.data.facets.attributes };
}

export type SearchPage =
  | { readonly kind: 'redirect'; readonly href: string }
  | {
      readonly kind: 'ok';
      readonly state: SearchState;
      readonly query: Record<string, string | string[]>;
      readonly result: ApiResult<SearchResult>;
      readonly hrefFor: (state: SearchState) => string;
    };

/**
 * Arama sayfası (`/tr/arama?q=`). `category` parametresiyle gelinirse (kayıtlı arama, başlıktaki
 * kutu) kategori sayfasına yönlendirir; API adlı alan süzgeçleri (`a.brand`) orada dile göre
 * adlandırılır.
 */
export const loadSearchPage = cache(async (queryJson: string): Promise<SearchPage> => {
  const { locale, config } = await pageContext();
  const query = await normalizePlace(JSON.parse(queryJson) as QueryInput);
  const generic = decodeSearch({ query, currency: config.currency, locale })!;
  const categoryParam = typeof query.category === 'string' ? query.category : undefined;
  const trail = categoryParam ? await categoryTrailById(categoryParam) : [];
  if (trail.length > 0) {
    const category = await loadCategoryPage(trail.at(-1)!.slug);
    if (category) {
      const attributes = filterAttributes(await loadCategorySchema(category.id));
      const known = new Set(attributes.map((a) => a.key));
      const state: SearchState = {
        ...generic,
        categoryId: category.id,
        attributes: Object.fromEntries(
          Object.entries(apiAttributeFilters(query)).filter(([key]) => known.has(key)),
        ),
      };
      const encoded = encodeSearch(state, { attributes, currency: config.currency, locale });
      const basePath = category.paths[locale] ?? trail.map((n) => n.slug);
      return {
        kind: 'redirect',
        href: categoryPathname(locale, [...basePath, ...encoded.segments], encoded.query),
      };
    }
  }

  // Hedef kategorinin süzgeci seçildi: arama o kategorinin sayfasında sürer. Seçilmediyse
  // (yalnızca fiyat, yer) arama sayfasında kalınır, `in` adresten düşer.
  const focused = await focusRedirect(query);
  if (focused) return { kind: 'redirect', href: focused };

  const hrefFor = (next: SearchState) =>
    searchPathname(locale, encodeSearch(next, { currency: config.currency, locale }).query);
  const encoded = encodeSearch(generic, { currency: config.currency, locale });
  if (!sameQuery(JSON.parse(queryJson) as QueryInput, encoded.query)) {
    return { kind: 'redirect', href: hrefFor(generic) };
  }
  return {
    kind: 'ok',
    state: generic,
    query: encoded.query,
    result: await loadSearch(generic),
    hrefFor,
  };
});
