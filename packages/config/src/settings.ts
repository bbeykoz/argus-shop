import { z } from 'zod';
import { marketConfigSchema, type MarketConfig } from './schema.js';

/**
 * Panelden düzenlenebilen market ayarları (Faz 8l, ADR-0064). Dosyadaki değerler varsayılandır;
 * veritabanı yalnızca farkı tutar. Kimlik niteliğindeki alanlar (market kodu, para birimi, diller,
 * saat dilimi, telefon/IBAN/kimlik türleri, yasal metin sürümleri, yaş sınırı) kodda kalır.
 */
export const SETTING_SECTIONS = [
  'listing',
  'payments',
  'shipping',
  'cashOnDelivery',
  'deposit',
  'reviews',
  'questions',
  'buyRequests',
  'sellerHoliday',
  'garage',
  'viewings',
  'boards',
  'trendingSearches',
  'support',
  'messaging',
  'notifications',
  'digital',
  'games',
  'homeHero',
  'priceInsight',
  'loan',
  'runningCost',
  'coupons',
  'multiBuy',
  'invites',
  'newsletter',
  'company',
  'disputes',
  'fraud',
  'penalties',
  'phishing',
  'finance',
  'promotions',
  'stores',
  'ads',
  'analytics',
  'storeStats',
  'sellerLevels',
  'trustWeights',
  'newMemberDays',
  'accountDeletionGraceDays',
  'dataExportLinkDays',
  'holidays',
] as const satisfies readonly (keyof MarketConfig)[];
export type SettingSection = (typeof SETTING_SECTIONS)[number];

/**
 * Herkese açık uçtan (`GET /v1/markets/:market/settings`) verilmeyen bölümler: dolandırıcılık
 * eşikleri, yaptırım basamakları ve güven puanı ağırlıkları kötüye kullanımı kolaylaştırır.
 */
export const PRIVATE_SETTING_SECTIONS = [
  'fraud',
  'penalties',
  'phishing',
  'messaging',
  'trustWeights',
] as const satisfies readonly SettingSection[];

export const isPublicSettingSection = (section: SettingSection): boolean =>
  !(PRIVATE_SETTING_SECTIONS as readonly string[]).includes(section);

export const isSettingSection = (value: string): value is SettingSection =>
  (SETTING_SECTIONS as readonly string[]).includes(value);

/**
 * Panelden değiştirilemeyen yollar: sağlayıcı ve adapter seçimi (sözleşme, sır ve kod gerektirir),
 * fatura numarası biçimi (kesintisiz sıra), "Ücretler" ekranında yönetilen ücret kuralları ve
 * mevcut kayıtların dayandığı destek konuları.
 */
export const LOCKED_PATHS = [
  'payments.provider',
  'payments.fees',
  'payments.categoryFees',
  'payments.mediatedCategoryFees',
  'shipping.carriers',
  'shipping.pointDelivery.carriers',
  'cashOnDelivery.carriers',
  'finance.invoicing.provider',
  'finance.invoicing.number',
  'support.categories',
] as const;

export type MarketOverrides = Partial<Record<SettingSection, unknown>>;

export interface SettingIssue {
  /** Noktalı yol, ör. `listing.durationDays` */
  readonly path: string;
  readonly code: 'invalid' | 'locked' | 'unknown' | 'section';
  /** Şema hatasında zod kodu (ör. `too_small`): panel alan mesajını buna göre seçer. */
  readonly reason?: string;
  readonly message: string;
}

export type ResolveResult =
  | { readonly ok: true; readonly config: MarketConfig }
  | { readonly ok: false; readonly issues: readonly SettingIssue[] };

type Shape = Record<string, z.ZodType>;
type Plain = Record<string, unknown>;

const isPlain = (value: unknown): value is Plain =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const SHAPE: Shape = marketConfigSchema.shape;

/** Sarmalayıcıların (isteğe bağlı, varsayılanlı, dönüşümlü) içindeki asıl şema düğümü. */
function unwrap(schema: z.ZodType | undefined): z.ZodType | undefined {
  let node = schema;
  for (let i = 0; node && i < 10; i += 1) {
    const def = node._zod.def as unknown as Record<string, unknown>;
    switch (def.type) {
      case 'pipe':
        node = def.in as z.ZodType;
        break;
      case 'optional':
      case 'nullable':
      case 'default':
      case 'readonly':
      case 'prefault':
        node = def.innerType as z.ZodType;
        break;
      default:
        return node;
    }
  }
  return node;
}

const defOf = (schema: z.ZodType | undefined) =>
  unwrap(schema)?._zod.def as unknown as Record<string, unknown> | undefined;

/** Şema düğümü bir nesneyse alanları; kayıt (record), dizi ve sayıl değerler tek parça sayılır. */
function objectShape(schema: z.ZodType | undefined): Shape | null {
  const def = defOf(schema);
  return def?.type === 'object' ? (def.shape as Shape) : null;
}

/**
 * Anahtarları sabit ve hepsi zorunlu kayıt (`z.record(z.enum(…), …)`, ör. bildirim kategorileri).
 * Dosyaya eklenen yeni anahtar, eskiden bütün yazılmış farkta eksik kalır.
 */
function isExhaustiveRecord(schema: z.ZodType | undefined): boolean {
  const def = defOf(schema);
  return (
    def?.type === 'record' &&
    def.partial !== true &&
    defOf(def.keyType as z.ZodType)?.type === 'enum'
  );
}

interface KeyedArray {
  /** Öğeyi tanıtan alan (ör. paket kodu). */
  readonly key: string;
  /** Dosyada olmayan öğe eklenemez. */
  readonly closed: boolean;
  readonly element: z.ZodType;
}

/**
 * Öğeleri anahtarla birleşen dizi (`.meta({ mergeBy })`, giydirme d5): yalnızca değişen öğenin
 * değişen alanı fark olarak yazılır, dosyaya sonradan eklenen öğe kaybolmaz.
 */
function keyedArray(schema: z.ZodType | undefined): KeyedArray | null {
  const node = unwrap(schema);
  const def = defOf(node);
  const meta = node?.meta();
  if (def?.type !== 'array' || typeof meta?.mergeBy !== 'string') return null;
  return { key: meta.mergeBy, closed: meta.closed === true, element: def.element as z.ZodType };
}

const itemsOf = (value: unknown, key: string): ReadonlyMap<unknown, Plain> | null =>
  Array.isArray(value) && value.every((item) => isPlain(item) && item[key] !== undefined)
    ? new Map((value as Plain[]).map((item) => [item[key], item]))
    : null;

/** Bölümün şeması (JSON şeması ve form için). */
export function sectionSchema(section: SettingSection): z.ZodType {
  return SHAPE[section]!;
}

/** Bölümün JSON şeması (yönetim panelindeki form şemadan üretilir). */
export function sectionJsonSchema(section: SettingSection): unknown {
  return z.toJSONSchema(sectionSchema(section), { unrepresentable: 'any', io: 'input' });
}

function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, i) => equal(item, b[i]));
  }
  if (isPlain(a) && isPlain(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    return [...keys].every((key) => equal(a[key], b[key]));
  }
  return false;
}

/**
 * Varsayılanın üzerine fark: nesne alanları tek tek, anahtarlı dizi öğe öğe, diğerleri (kayıt,
 * dizi, sayıl) bütün. Zorunlu anahtarlı kayıtta eksik anahtar varsayılandan gelir.
 */
export function mergeValue(
  schema: z.ZodType | undefined,
  base: unknown,
  override: unknown,
): unknown {
  if (override === undefined) return base;
  const keyed = keyedArray(schema);
  const [baseItems, items] = keyed
    ? [itemsOf(base, keyed.key), itemsOf(override, keyed.key)]
    : [null, null];
  if (keyed && baseItems && items) {
    return [
      ...[...baseItems].map(([id, item]) => mergeValue(keyed.element, item, items.get(id))),
      ...[...items].filter(([id]) => !baseItems.has(id)).map(([, item]) => item),
    ];
  }
  if (isExhaustiveRecord(schema) && isPlain(base) && isPlain(override)) {
    return { ...base, ...override };
  }
  const shape = objectShape(schema);
  if (!shape || !isPlain(base) || !isPlain(override)) return override;
  const out: Plain = { ...base };
  for (const [key, value] of Object.entries(override)) {
    out[key] = mergeValue(shape[key], base[key], value);
  }
  return out;
}

/** Değerin varsayılandan farkı; aynıysa `undefined`. */
export function diffValue(schema: z.ZodType | undefined, base: unknown, value: unknown): unknown {
  const keyed = keyedArray(schema);
  const [baseItems, items] = keyed
    ? [itemsOf(base, keyed.key), itemsOf(value, keyed.key)]
    : [null, null];
  if (keyed && baseItems && items) {
    const out = [...items].flatMap(([id, item]) => {
      const diff = baseItems.has(id)
        ? diffValue(keyed.element, baseItems.get(id), item)
        : { ...item };
      return diff === undefined ? [] : [{ [keyed.key]: id, ...(diff as Plain) }];
    });
    return out.length ? out : undefined;
  }
  const shape = objectShape(schema);
  if (shape && isPlain(base) && isPlain(value)) {
    const out = Object.entries(value).flatMap(([key, item]) => {
      const diff = diffValue(shape[key], base[key], item);
      return diff === undefined ? [] : [[key, diff] as const];
    });
    return out.length ? Object.fromEntries(out) : undefined;
  }
  return equal(base, value) ? undefined : value;
}

/** Şemada olmayan alanlar ve kapalı dizide dosyada olmayan öğeler (sessizce atılmasın). */
function unknownPaths(
  schema: z.ZodType | undefined,
  value: unknown,
  base: unknown,
  prefix: string,
): string[] {
  const keyed = keyedArray(schema);
  const items = keyed && itemsOf(value, keyed.key);
  if (keyed && items) {
    const baseItems = itemsOf(base, keyed.key);
    return [...items].flatMap(([id, item]) => {
      const path = `${prefix}.${String(id)}`;
      return keyed.closed && !baseItems?.has(id)
        ? [path]
        : unknownPaths(keyed.element, item, baseItems?.get(id), path);
    });
  }
  const shape = objectShape(schema);
  if (!shape || !isPlain(value)) return [];
  return Object.entries(value).flatMap(([key, item]) =>
    key in shape
      ? unknownPaths(shape[key], item, isPlain(base) ? base[key] : undefined, `${prefix}.${key}`)
      : [`${prefix}.${key}`],
  );
}

const at = (value: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((node, key) => (isPlain(node) ? node[key] : undefined), value);

/**
 * Varsayılan + fark → geçerli yapılandırma. Bölüm, bilinmeyen alan, kilitli yol ve tam şema
 * (çapraz kurallar dahil) denetlenir; sorun varsa yapılandırma üretilmez.
 */
export function resolveMarketConfig(
  defaults: MarketConfig,
  overrides: MarketOverrides,
): ResolveResult {
  const issues: SettingIssue[] = [];
  const merged: Plain = { ...defaults };
  for (const [section, value] of Object.entries(overrides)) {
    if (!isSettingSection(section)) {
      issues.push({ path: section, code: 'section', message: 'Düzenlenemeyen bölüm' });
      continue;
    }
    const schema = sectionSchema(section);
    for (const path of unknownPaths(schema, value, defaults[section], section)) {
      issues.push({ path, code: 'unknown', message: 'Şemada olmayan alan' });
    }
    merged[section] = mergeValue(schema, defaults[section], value);
  }
  for (const path of LOCKED_PATHS) {
    if (!equal(at(merged, path), at(defaults, path))) {
      issues.push({ path, code: 'locked', message: 'Bu alan panelden değiştirilemez' });
    }
  }
  if (issues.length) return { ok: false, issues };
  const parsed = marketConfigSchema.safeParse(merged);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map((issue) => ({
        path: issue.path.map(String).join('.'),
        code: 'invalid' as const,
        reason: issue.code,
        message: issue.message,
      })),
    };
  }
  return { ok: true, config: parsed.data };
}
