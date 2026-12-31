import { AREA_TEXT_MAX, decodeArea, DEPARTMENT_IDS, type DepartmentId } from '@argus/config';
import { z } from 'zod';

/** Sıralamalar. `nearest` konum ister; `fastest` dijital ilanın teslim süresidir; `attr:<anahtar>:asc|desc` kategorinin sayı alanına göre. */
export const SEARCH_SORTS = [
  'recommended',
  'newest',
  'popular',
  'bestselling',
  'fastest',
  'priceAsc',
  'priceDesc',
  'nearest',
] as const;
export type SearchSort =
  | (typeof SEARCH_SORTS)[number]
  | { readonly attribute: string; readonly direction: 'asc' | 'desc' };

export const SINCE_WINDOWS = { '24h': 24, '7d': 24 * 7, '30d': 24 * 30 } as const;
export const PAGE_SIZE_DEFAULT = 24;
export const PAGE_SIZE_MAX = 48;
/** Sayfa numarasıyla en fazla bu kadar sayfa (daha derini imleçle); dizin penceresi 10 000. */
export const PAGE_MAX = 200;

const ATTR_SORT = /^attr:([a-zA-Z][a-zA-Z0-9_]{0,49}):(asc|desc)$/;
/** Dağılımı istenen alan: `price` ya da kategorinin sayı alanı. */
const DISTRIBUTION_ATTRIBUTE = /^[a-zA-Z][a-zA-Z0-9_]{0,49}$/;
const ATTR_PARAM = /^a\.([a-zA-Z][a-zA-Z0-9_]{0,49})(?:\.(min|max))?$/;

const amount = z.coerce.number().int().min(0).refine(Number.isSafeInteger);
const flag = z.enum(['true', 'false']).transform((v) => v === 'true');

/** Haritada çizilen alanın yazısı (`encodeArea`). */
export const drawnArea = z
  .string()
  .max(AREA_TEXT_MAX)
  .refine((text) => decodeArea(text) !== null, 'argus.invalidLocation');

/** Kategori alanı süzgeci: seçimli alanlarda değerler, sayıda aralık, evet/hayırda tek değer. */
export interface AttributeFilter {
  values?: string[];
  min?: number;
  max?: number;
}

/**
 * Sorgu dizesi: `?q=&category=&place=&drawn=&similarTo=&near=lat,lng&radiusKm=&priceMin=&priceMax=&safePay=true
 * &business=true&store=true&freeShipping=true&topRated=true&fast=true&priceDrop=true&department=women&seller=tr_…&photos=true&since=24h&sort=&page=&size=&cursor=&interpret=false` ve kategori
 * alanları `a.brand=renault,fiat`, `a.year.min=2018`, `a.km.max=100000`, `a.damageRecord=false`.
 */
export const searchQuerySchema = z
  .object({
    q: z.string().trim().max(200).optional(),
    category: z.uuid().optional(),
    place: z.uuid().optional(),
    /** Haritada çizilen alan (ADR-0142): merkezi içinde kalan ilçelerin ilanları. */
    drawn: drawnArea.optional(),
    /** Fotoğrafla arama (rakip 3c): `POST /v1/search/photo` yanıtındaki kimlik. */
    similarTo: z.uuid().optional(),
    near: z
      .string()
      .regex(/^-?\d{1,3}(\.\d+)?,-?\d{1,3}(\.\d+)?$/)
      .transform((v) => {
        const [lat, lng] = v.split(',').map(Number) as [number, number];
        return { lat, lng };
      })
      .refine((p) => Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180, 'argus.invalidLocation')
      .optional(),
    radiusKm: z.coerce.number().int().min(1).max(500).optional(),
    priceMin: amount.optional(),
    priceMax: amount.optional(),
    safePay: flag.optional(),
    business: flag.optional(),
    /** Yalnızca etkin mağaza aboneliği olan satıcıların ilanları (Faz 8f). */
    store: flag.optional(),
    /** Mağaza çipleri (giydirme d1): kargo bedava, yüksek puanlı ve hızlı teslimat mağazaları. */
    freeShipping: flag.optional(),
    topRated: flag.optional(),
    fast: flag.optional(),
    /** Gerçek fiyat düşüşü süren mağaza ürünleri (giydirme d3); `store=true` ister. */
    priceDrop: flag.optional(),
    /** Mağaza bölümü (giydirme d4): bölümün bütün kategorileri; `store=true` ister. */
    department: z.enum(DEPARTMENT_IDS).optional(),
    /** Tek satıcının ilanları (mağaza içi arama); herkese açık kullanıcı kimliği. */
    seller: z.string().trim().min(1).max(64).optional(),
    photos: flag.optional(),
    /** Boya/değişen çipleri (giydirme b2): "Değişensiz", "Boyasız". */
    noReplaced: flag.optional(),
    noPaint: flag.optional(),
    since: z.enum(Object.keys(SINCE_WINDOWS) as [keyof typeof SINCE_WINDOWS]).optional(),
    sort: z
      .union([z.enum(SEARCH_SORTS), z.string().regex(ATTR_SORT)])
      .transform((v): SearchSort => {
        const match = ATTR_SORT.exec(v);
        return match
          ? { attribute: match[1]!, direction: match[2] as 'asc' | 'desc' }
          : (v as SearchSort);
      })
      .optional(),
    page: z.coerce.number().int().min(1).max(PAGE_MAX).optional(),
    size: z.coerce.number().int().min(1).max(PAGE_SIZE_MAX).optional(),
    cursor: z
      .string()
      .regex(/^[\w-]{1,500}$/)
      .optional(),
    /** `false`: sorgudaki yer adı süzgece çevrilmez (kullanıcı yorumu kaldırdı). */
    interpret: flag.optional(),
  })
  .catchall(z.string().max(500))
  .superRefine((value, ctx) => {
    for (const key of Object.keys(value)) {
      if (key in searchQueryKeys) continue;
      if (!ATTR_PARAM.test(key))
        ctx.addIssue({ code: 'custom', path: [key], message: 'argus.unknownParameter' });
    }
    if (value.sort === 'bestselling' && !value.store) {
      ctx.addIssue({ code: 'custom', path: ['sort'], message: 'argus.storeRequired' });
    }
    if (value.priceDrop && !value.store) {
      ctx.addIssue({ code: 'custom', path: ['priceDrop'], message: 'argus.storeRequired' });
    }
    if (value.department && !value.store) {
      ctx.addIssue({ code: 'custom', path: ['department'], message: 'argus.storeRequired' });
    }
    if (value.sort === 'nearest' && !value.near && !value.place) {
      ctx.addIssue({ code: 'custom', path: ['sort'], message: 'argus.locationRequired' });
    }
    if (value.radiusKm !== undefined && !value.near) {
      ctx.addIssue({ code: 'custom', path: ['radiusKm'], message: 'argus.locationRequired' });
    }
    if (
      value.priceMin !== undefined &&
      value.priceMax !== undefined &&
      value.priceMin > value.priceMax
    ) {
      ctx.addIssue({ code: 'custom', path: ['priceMin'], message: 'argus.invalidRange' });
    }
  })
  .transform((value) => {
    const attributes: Record<string, AttributeFilter> = {};
    const rest: Record<string, unknown> = {};
    for (const [key, raw] of Object.entries(value)) {
      const match = ATTR_PARAM.exec(key);
      if (!match || key in searchQueryKeys) {
        rest[key] = raw;
        continue;
      }
      const [, name, bound] = match as unknown as [string, string, 'min' | 'max' | undefined];
      const filter = (attributes[name] ??= {});
      if (bound) {
        const number = Number(String(raw).replace(',', '.'));
        if (Number.isFinite(number)) filter[bound] = number;
      } else {
        const values = String(raw)
          .split(',')
          .map((v) => v.trim())
          .filter(Boolean)
          .slice(0, 50);
        if (values.length > 0) filter.values = values;
      }
    }
    return { ...(rest as SearchParamsBase), attributes };
  });

/** Aralık seçicinin dağılımı (giydirme b3): `attribute` ve aramanın bütün parametreleri. */
export const distributionQuerySchema = z
  .looseObject({ attribute: z.string().regex(DISTRIBUTION_ATTRIBUTE) })
  .transform(({ attribute, ...rest }, ctx) => {
    const search = searchQuerySchema.safeParse(rest);
    if (search.success) return { attribute, search: search.data };
    for (const issue of search.error.issues) {
      ctx.addIssue({ code: 'custom', path: issue.path, message: issue.message });
    }
    return z.NEVER;
  });

/** Bilinen parametre adları (kategori alanları `a.` önekiyle ayrılır). */
const searchQueryKeys: Record<string, true> = Object.fromEntries(
  [
    'q',
    'category',
    'place',
    'drawn',
    'similarTo',
    'near',
    'radiusKm',
    'priceMin',
    'priceMax',
    'safePay',
    'business',
    'store',
    'freeShipping',
    'topRated',
    'fast',
    'priceDrop',
    'department',
    'seller',
    'photos',
    'noReplaced',
    'noPaint',
    'since',
    'sort',
    'page',
    'size',
    'cursor',
    'interpret',
  ].map((k) => [k, true]),
);

interface SearchParamsBase {
  readonly q?: string;
  readonly category?: string;
  readonly place?: string;
  readonly drawn?: string;
  readonly similarTo?: string;
  readonly near?: { readonly lat: number; readonly lng: number };
  readonly radiusKm?: number;
  readonly priceMin?: number;
  readonly priceMax?: number;
  readonly safePay?: boolean;
  readonly business?: boolean;
  readonly store?: boolean;
  readonly freeShipping?: boolean;
  readonly topRated?: boolean;
  readonly fast?: boolean;
  readonly priceDrop?: boolean;
  readonly department?: DepartmentId;
  readonly seller?: string;
  readonly photos?: boolean;
  readonly noReplaced?: boolean;
  readonly noPaint?: boolean;
  readonly since?: keyof typeof SINCE_WINDOWS;
  readonly sort?: SearchSort;
  readonly page?: number;
  readonly size?: number;
  readonly cursor?: string;
  readonly interpret?: boolean;
}

export type SearchParams = SearchParamsBase & {
  readonly attributes: Readonly<Record<string, AttributeFilter>>;
};

export const suggestQuerySchema = z.strictObject({
  q: z.string().trim().min(1).max(100),
});
