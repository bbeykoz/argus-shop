import {
  decodeArea,
  isDepartmentId,
  isPropertyTabId,
  type DepartmentId,
  type PropertyTabId,
} from '@argus/config';
import type { Currency, Locale } from '@argus/types';
import {
  formatAmountInput,
  formatNumberInput,
  parseAmountInput,
  parseNumberInput,
  slugify,
} from '@argus/i18n/client';
import { isUuid, type AttributeType } from './listing-api';

/**
 * Arama ve kategori sayfası adresleri (ADR-0021).
 *
 * - Kategori yolu kökte: `/tr/vasita/otomobil`. Tek seçilen marka, seri ve model yola eklenir:
 *   `/tr/vasita/otomobil/bmw/3-series/320i`.
 * - Kategori alanı parametreleri o dilde alanın adıyla: `?yil_min=2018&yakit=diesel`. Değerler
 *   dilden bağımsız seçenek anahtarlarıdır.
 * - Genel parametreler dilden bağımsız kısa adlarla: `q`, `like`, `place`, `draw`, `min`, `max`, `safe`,
 *   `store`, `dept`, `free`, `top`, `fast`, `drop`, `photos`, `norep`, `nopaint`, `seller`, `since`, `sort`, `page`, `view`, `tab`, `interpret`.
 * - Tutarlar ve sayılar kullanıcının yazdığı yerel biçimde (`1.250,50`).
 */

export const SORTS = [
  'recommended',
  'newest',
  'popular',
  'bestselling',
  'fastest',
  'priceAsc',
  'priceDesc',
  'nearest',
] as const;
export type Sort = (typeof SORTS)[number];
/** Sıralama seçilmemişse: metin ve fotoğraf aramasında uygunluk, diğerlerinde en yeni. */
export const defaultSort = (state: { readonly q?: string; readonly like?: string }): Sort =>
  state.q || state.like ? 'recommended' : 'newest';
export const SINCE = ['24h', '7d', '30d'] as const;
export type Since = (typeof SINCE)[number];
export const VIEWS = ['gallery', 'list', 'table', 'map'] as const;
export type View = (typeof VIEWS)[number];

/** Seçilmemiş görünüm: tablo sütunu olan kategoride tablo (giydirme b1), değilse galeri. */
export function defaultView(columns: readonly unknown[] | undefined): View {
  return columns && columns.length > 0 ? 'table' : 'gallery';
}
/** API ile aynı sınır: daha derin sayfa yok (ADR-0020). */
export const PAGE_MAX = 200;

export interface AttributeFilter {
  readonly values?: readonly string[];
  readonly min?: number;
  readonly max?: number;
}

/** Sayfanın arama durumu (API adlarıyla; tutarlar kuruş/cent). */
export interface SearchState {
  readonly q?: string;
  /** Fotoğrafla aramanın kimliği (rakip 3c); bir saat geçerlidir. */
  readonly like?: string;
  readonly categoryId?: string;
  readonly placeId?: string;
  /** Haritada çizilen alan (ADR-0142); seçili yerle birlikte olmaz. */
  readonly drawn?: string;
  readonly priceMin?: number;
  readonly priceMax?: number;
  readonly safePay?: true;
  /** Yalnızca etkin mağaza aboneliği olan satıcıların ilanları (Faz 8f). */
  readonly store?: true;
  /** Mağaza çipleri (giydirme d1): kargo bedava, yüksek puanlı satıcılar, hızlı teslimat. */
  readonly freeShipping?: true;
  readonly topRated?: true;
  readonly fast?: true;
  /** Fiyatı düşen mağaza ürünleri (giydirme d3); yalnızca `store` ile. */
  readonly priceDrop?: true;
  /** Mağaza bölümü (giydirme d4); yalnızca `store` ile ve kategorisiz aramada. */
  readonly department?: DepartmentId;
  /** `true` yalnızca kurumsal, `false` yalnızca bireysel satıcı. */
  readonly business?: boolean;
  readonly photos?: true;
  /** Boya/değişen çipleri (giydirme b2): "Değişensiz", "Boyasız". */
  readonly noReplaced?: true;
  readonly noPaint?: true;
  readonly since?: Since;
  readonly sort?: Sort;
  readonly page?: number;
  readonly view?: View;
  /** Emlak girişinde açık sekme (giydirme b4); aramayı değiştirmez. */
  readonly tab?: PropertyTabId;
  /** `false`: sorgudaki yer adı süzgece çevrilmez. */
  readonly interpret?: false;
  readonly attributes: Readonly<Record<string, AttributeFilter>>;
}

/** Süzgeci olan kategori alanı (kategori şemasından). */
export interface FilterAttribute {
  readonly key: string;
  readonly type: AttributeType;
  readonly name: string;
  readonly dependsOn: string | null;
}

/** Adres çubuğundaki sorgu: `?a=1&a=2` tekrar eden parametreleri dizi olarak taşır. */
export type QueryInput = Readonly<Record<string, string | readonly string[] | undefined>>;
export type QueryOutput = Record<string, string | string[]>;

const GENERIC = [
  'q',
  'like',
  'place',
  'draw',
  'min',
  'max',
  'safe',
  'store',
  'dept',
  'free',
  'top',
  'fast',
  'drop',
  'photos',
  'norep',
  'nopaint',
  'seller',
  'since',
  'sort',
  'page',
  'view',
  'tab',
  'interpret',
  'category',
  // Arama sayfasındaki süzgeçlerin ait olduğu kategori (`loadSearchPage` kategori sayfasına taşır).
  'in',
] as const;
const VALUE = /^[a-z0-9][a-z0-9-]{0,99}$/;
const SELECTABLE: readonly AttributeType[] = ['SELECT', 'MULTISELECT'];

const list = (value: string | readonly string[] | undefined): string[] =>
  (typeof value === 'string' ? [value] : (value ?? []))
    .flatMap((v) => v.split(','))
    .map((v) => v.trim())
    .filter(Boolean);
/** Tek değerli parametre (virgül bölünmez: `250.000,50` bir tutardır). */
const one = (value: string | readonly string[] | undefined): string | undefined =>
  (typeof value === 'string' ? value : value?.[0])?.trim() || undefined;

/**
 * Alanın adresteki adı: o dildeki adından (`Yıl` → `yil`, `Hasar kaydı var` →
 * `hasar_kaydi_var`). Genel bir parametreyle veya başka bir alanla çakışırsa alan anahtarı.
 */
export function paramNames(attributes: readonly FilterAttribute[]): ReadonlyMap<string, string> {
  const taken = new Set<string>(GENERIC);
  const result = new Map<string, string>();
  const keys = new Set(attributes.map((a) => a.key.toLowerCase()));
  for (const attribute of attributes) {
    const name = slugify(attribute.name, 40).replace(/-/g, '_');
    const usable = name !== '' && !taken.has(name) && !keys.has(name.replace(/_(min|max)$/, ''));
    const param = usable ? name : attribute.key;
    taken.add(param);
    result.set(attribute.key, param);
  }
  return result;
}

/** Yola yazılan en çok alan sayısı (marka, seri, model). */
const PATH_DEPTH = 3;

/**
 * Yola yazılan alanlar: bağımlısı olan ilk seçimli alan ve sırayla bağımlıları (marka → seri →
 * model). Bağımlısı olan alan yoksa boş.
 */
export function pathAttributes(attributes: readonly FilterAttribute[]): readonly FilterAttribute[] {
  const childOf = (key: string) =>
    attributes.find((a) => a.dependsOn === key && a.type === 'SELECT');
  const root = attributes.find(
    (a) => a.type === 'SELECT' && a.dependsOn === null && childOf(a.key) !== undefined,
  );
  const chain: FilterAttribute[] = [];
  let next = root;
  while (next && chain.length < PATH_DEPTH) {
    chain.push(next);
    next = childOf(next.key);
  }
  return chain;
}

/** En az değer en çoktan büyükse yer değiştirir (yanlış sırayla yazılmış aralık). */
const ordered = (
  min: number | undefined,
  max: number | undefined,
): readonly [number | undefined, number | undefined] =>
  min !== undefined && max !== undefined && min > max ? [max, min] : [min, max];

interface DecodeInput {
  readonly query: QueryInput;
  /** Kategori yolundan sonraki parçalar (marka, seri, model). */
  readonly segments?: readonly string[];
  readonly categoryId?: string;
  readonly attributes?: readonly FilterAttribute[];
  readonly currency: Currency;
  readonly locale: Locale;
}

/** Adresten durum. Geçersiz değer yok sayılır; çözülemeyen yol parçası için null. */
export function decodeSearch(input: DecodeInput): SearchState | null {
  const { query, currency, locale } = input;
  const attributes = input.attributes ?? [];
  const names = paramNames(attributes);
  const amount = (value: string | undefined) => {
    if (!value) return undefined;
    const minor = parseAmountInput(value, currency, locale);
    return minor === null || minor < 0 ? undefined : minor;
  };
  const number = (value: string | undefined) => {
    if (!value) return undefined;
    return parseNumberInput(value, locale) ?? undefined;
  };

  const filters: Record<string, AttributeFilter> = {};
  for (const attribute of attributes) {
    const name = names.get(attribute.key)!;
    if (SELECTABLE.includes(attribute.type)) {
      const values = [...new Set(list(query[name]).filter((v) => VALUE.test(v)))].slice(0, 50);
      if (values.length > 0) filters[attribute.key] = { values };
    } else if (attribute.type === 'BOOLEAN') {
      const value = one(query[name]);
      if (value === '1' || value === '0') {
        filters[attribute.key] = { values: [value === '1' ? 'true' : 'false'] };
      }
    } else if (attribute.type === 'NUMBER') {
      const [min, max] = ordered(
        number(one(query[`${name}_min`])),
        number(one(query[`${name}_max`])),
      );
      if (min !== undefined || max !== undefined) {
        filters[attribute.key] = {
          ...(min !== undefined ? { min } : {}),
          ...(max !== undefined ? { max } : {}),
        };
      }
    }
  }

  const segments = input.segments ?? [];
  const chain = pathAttributes(attributes);
  if (segments.length > 0) {
    if (segments.length > chain.length || !segments.every((s) => VALUE.test(s))) return null;
    // Her parça üstünün değerine eklenir: `bmw`, `bmw-3-series`, `bmw-3-series-320i`.
    segments.forEach((_, depth) => {
      filters[chain[depth]!.key] = { values: [segments.slice(0, depth + 1).join('-')] };
    });
  }
  // Üstü seçili olmayan alan (ör. markasız seri) düşer.
  for (const { key, dependsOn } of chain) {
    if (dependsOn !== null && !filters[dependsOn]) delete filters[key];
  }

  const q = one(query.q)?.slice(0, 200);
  const place = one(query.place);
  const like = one(query.like);
  const drawn = one(query.draw);
  const [priceMin, priceMax] = ordered(amount(one(query.min)), amount(one(query.max)));
  const seller = one(query.seller);
  const since = one(query.since);
  const sort = one(query.sort);
  const page = Number(one(query.page));
  const view = one(query.view);
  const tab = one(query.tab);
  const store = one(query.store) === '1';
  const department = one(query.dept);
  return {
    ...(q ? { q } : {}),
    ...(isUuid(like) ? { like } : {}),
    ...(input.categoryId ? { categoryId: input.categoryId } : {}),
    // Süzgeçten yer seçen kişi çizdiği alanı bırakmıştır.
    ...(isUuid(place) ? { placeId: place } : drawn && decodeArea(drawn) ? { drawn } : {}),
    ...(priceMin !== undefined ? { priceMin } : {}),
    ...(priceMax !== undefined ? { priceMax } : {}),
    ...(one(query.safe) === '1' ? { safePay: true as const } : {}),
    ...(store ? { store: true as const } : {}),
    ...(store && !input.categoryId && isDepartmentId(department) ? { department } : {}),
    ...(one(query.free) === '1' ? { freeShipping: true as const } : {}),
    ...(one(query.top) === '1' ? { topRated: true as const } : {}),
    ...(one(query.fast) === '1' ? { fast: true as const } : {}),
    ...(store && one(query.drop) === '1' ? { priceDrop: true as const } : {}),
    ...(one(query.photos) === '1' ? { photos: true as const } : {}),
    ...(one(query.norep) === '1' ? { noReplaced: true as const } : {}),
    ...(one(query.nopaint) === '1' ? { noPaint: true as const } : {}),
    ...(seller === 'business' || seller === 'individual'
      ? { business: seller === 'business' }
      : {}),
    ...((SINCE as readonly unknown[]).includes(since) ? { since: since as Since } : {}),
    ...((SORTS as readonly unknown[]).includes(sort) && (sort !== 'bestselling' || store)
      ? { sort: sort as Sort }
      : {}),
    ...(Number.isInteger(page) && page > 1 && page <= PAGE_MAX ? { page } : {}),
    ...((VIEWS as readonly unknown[]).includes(view) ? { view: view as View } : {}),
    ...(isPropertyTabId(tab) ? { tab } : {}),
    ...(one(query.interpret) === '0' ? { interpret: false as const } : {}),
    attributes: filters,
  };
}

/** Durumdan adres: yol parçaları (marka, seri, model) ve sorgu. */
export function encodeSearch(
  state: SearchState,
  options: {
    readonly attributes?: readonly FilterAttribute[];
    readonly currency: Currency;
    readonly locale: Locale;
  },
): { readonly segments: string[]; readonly query: QueryOutput } {
  const { currency, locale } = options;
  const attributes = options.attributes ?? [];
  const names = paramNames(attributes);
  const segments: string[] = [];
  const inPath = new Set<string>();
  let prefix = '';
  for (const { key } of pathAttributes(attributes)) {
    const values = state.attributes[key]?.values ?? [];
    const value = values[0];
    if (values.length !== 1 || !value?.startsWith(prefix)) break;
    const segment = value.slice(prefix.length);
    if (!VALUE.test(segment)) break;
    segments.push(segment);
    inPath.add(key);
    prefix = `${value}-`;
  }

  const query: QueryOutput = {};
  if (state.q) query.q = state.q;
  if (state.like) query.like = state.like;
  if (state.placeId) query.place = state.placeId;
  if (state.drawn) query.draw = state.drawn;
  if (state.priceMin !== undefined) query.min = formatAmountInput(state.priceMin, currency, locale);
  if (state.priceMax !== undefined) query.max = formatAmountInput(state.priceMax, currency, locale);
  if (state.safePay) query.safe = '1';
  if (state.store) query.store = '1';
  if (state.department) query.dept = state.department;
  if (state.freeShipping) query.free = '1';
  if (state.topRated) query.top = '1';
  if (state.fast) query.fast = '1';
  if (state.priceDrop) query.drop = '1';
  if (state.photos) query.photos = '1';
  if (state.noReplaced) query.norep = '1';
  if (state.noPaint) query.nopaint = '1';
  if (state.business !== undefined) query.seller = state.business ? 'business' : 'individual';
  if (state.since) query.since = state.since;
  for (const attribute of attributes) {
    const filter = state.attributes[attribute.key];
    if (!filter || inPath.has(attribute.key)) continue;
    const name = names.get(attribute.key)!;
    if (SELECTABLE.includes(attribute.type) && filter.values?.length) {
      query[name] = filter.values.length === 1 ? filter.values[0]! : [...filter.values];
    } else if (attribute.type === 'BOOLEAN' && filter.values?.[0]) {
      query[name] = filter.values[0] === 'true' ? '1' : '0';
    } else if (attribute.type === 'NUMBER') {
      if (filter.min !== undefined) query[`${name}_min`] = formatNumberInput(filter.min, locale);
      if (filter.max !== undefined) query[`${name}_max`] = formatNumberInput(filter.max, locale);
    }
  }
  if (state.sort) query.sort = state.sort;
  // Varsayılan kategoriye göre değiştiği için seçilen her görünüm yazılır.
  if (state.view) query.view = state.view;
  if (state.tab) query.tab = state.tab;
  if (state.interpret === false) query.interpret = '0';
  if (state.page && state.page > 1) query.page = String(state.page);
  return { segments, query };
}

/** Arama API'sinin sorgusu (`/v1/search?...`, ADR-0020). */
export function apiQuery(state: SearchState, size: number): URLSearchParams {
  const query = new URLSearchParams();
  const set = (key: string, value: string | number | undefined) => {
    if (value !== undefined) query.set(key, String(value));
  };
  set('q', state.q);
  set('similarTo', state.like);
  set('category', state.categoryId);
  set('place', state.placeId);
  set('drawn', state.drawn);
  set('priceMin', state.priceMin);
  set('priceMax', state.priceMax);
  if (state.safePay) set('safePay', 'true');
  if (state.store) set('store', 'true');
  if (state.store) set('department', state.department);
  if (state.freeShipping) set('freeShipping', 'true');
  if (state.topRated) set('topRated', 'true');
  if (state.fast) set('fast', 'true');
  // API bu ikisini yalnızca mağaza ürünlerinde kabul eder.
  if (state.store && state.priceDrop) set('priceDrop', 'true');
  if (state.photos) set('photos', 'true');
  if (state.noReplaced) set('noReplaced', 'true');
  if (state.noPaint) set('noPaint', 'true');
  if (state.business !== undefined) set('business', String(state.business));
  set('since', state.since);
  // Yakınlık konum ister; yer seçili değilse yok sayılır.
  const sortable =
    (state.sort !== 'nearest' || state.placeId) && (state.sort !== 'bestselling' || state.store);
  if (sortable) set('sort', state.sort);
  set('page', state.page);
  set('size', size);
  if (state.interpret === false) set('interpret', 'false');
  if (state.categoryId) {
    for (const [key, filter] of Object.entries(state.attributes)) {
      if (filter.values?.length) set(`a.${key}`, filter.values.join(','));
      set(`a.${key}.min`, filter.min);
      set(`a.${key}.max`, filter.max);
    }
  }
  return query;
}

/**
 * Kayıtlı aramanın süzgeçleri (API `savedSearchFiltersSchema`): sayfa, görünüm, tarih ve mağaza
 * rafları (çok satanlar, fiyatı düşenler) hariç; özet yalnızca yeni ilanları bildirir.
 */
export interface SavedFilters {
  readonly q?: string;
  readonly placeId?: string;
  readonly drawn?: string;
  readonly priceMin?: number;
  readonly priceMax?: number;
  readonly safePay?: true;
  readonly business?: boolean;
  readonly photos?: true;
  readonly store?: true;
  readonly department?: DepartmentId;
  readonly freeShipping?: true;
  readonly topRated?: true;
  readonly fast?: true;
  readonly noReplaced?: true;
  readonly noPaint?: true;
  readonly sort?: Exclude<Sort, 'nearest' | 'bestselling' | 'fastest'>;
  readonly attributes?: Readonly<Record<string, AttributeFilter>>;
}

export function savedFilters(state: SearchState): SavedFilters {
  const attributes = Object.fromEntries(
    Object.entries(state.attributes).filter(
      ([, f]) => f.values?.length || f.min !== undefined || f.max !== undefined,
    ),
  );
  return {
    ...(state.q ? { q: state.q } : {}),
    ...(state.placeId ? { placeId: state.placeId } : {}),
    ...(state.drawn ? { drawn: state.drawn } : {}),
    ...(state.priceMin !== undefined ? { priceMin: state.priceMin } : {}),
    ...(state.priceMax !== undefined ? { priceMax: state.priceMax } : {}),
    ...(state.safePay ? { safePay: true as const } : {}),
    ...(state.business !== undefined ? { business: state.business } : {}),
    ...(state.photos ? { photos: true as const } : {}),
    ...(state.store ? { store: true as const } : {}),
    ...(state.department ? { department: state.department } : {}),
    ...(state.freeShipping ? { freeShipping: true as const } : {}),
    ...(state.topRated ? { topRated: true as const } : {}),
    ...(state.fast ? { fast: true as const } : {}),
    ...(state.noReplaced ? { noReplaced: true as const } : {}),
    ...(state.noPaint ? { noPaint: true as const } : {}),
    ...(state.sort &&
    state.sort !== 'nearest' &&
    state.sort !== 'bestselling' &&
    state.sort !== 'fastest'
      ? { sort: state.sort }
      : {}),
    ...(state.categoryId && Object.keys(attributes).length > 0 ? { attributes } : {}),
  };
}

/**
 * Kayıtlı aramayı açan adres: arama sayfası, API adlarıyla (`category`, `a.brand`). Arama sayfası
 * kategori varsa kategori sayfasının adresine yönlendirir; alan adları orada dile göre çözülür.
 */
export function savedSearchQuery(
  categoryId: string | null,
  filters: SavedFilters,
  currency: Currency,
  locale: Locale,
): QueryOutput {
  const { segments: _, query } = encodeSearch({ ...filters, attributes: {} }, { currency, locale });
  if (categoryId) query.category = categoryId;
  for (const [key, filter] of Object.entries(filters.attributes ?? {})) {
    if (filter.values?.length) query[`a.${key}`] = filter.values.join(',');
    if (filter.min !== undefined) query[`a.${key}.min`] = String(filter.min);
    if (filter.max !== undefined) query[`a.${key}.max`] = String(filter.max);
  }
  return query;
}

/** Arama sayfasına gelen API adlı alan süzgeçleri (`a.brand=x`, `a.km.max=5`). */
export function apiAttributeFilters(query: QueryInput): Record<string, AttributeFilter> {
  const result: Record<string, { values?: string[]; min?: number; max?: number }> = {};
  for (const [name, raw] of Object.entries(query)) {
    const match = /^a\.([a-zA-Z][a-zA-Z0-9_]{0,49})(?:\.(min|max))?$/.exec(name);
    if (!match) continue;
    const [, key, bound] = match as unknown as [string, string, 'min' | 'max' | undefined];
    const filter = (result[key] ??= {});
    if (bound) {
      const value = Number(one(raw));
      if (Number.isFinite(value)) filter[bound] = value;
    } else {
      const values = list(raw).filter((v) => VALUE.test(v) || v === 'true' || v === 'false');
      if (values.length > 0) filter.values = values.slice(0, 50);
    }
  }
  return result;
}
