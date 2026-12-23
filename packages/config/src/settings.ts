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
  'support',
  'messaging',
  'notifications',
  'digital',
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

/** Şema düğümü bir nesneyse alanları; kayıt (record), dizi ve sayıl değerler tek parça sayılır. */
function objectShape(schema: z.ZodType | undefined): Shape | null {
  let node = schema as { _zod?: { def: Record<string, unknown> } } | undefined;
  for (let i = 0; node?._zod && i < 10; i += 1) {
    const def = node._zod.def;
    switch (def.type) {
      case 'object':
        return def.shape as Shape;
      case 'pipe':
        node = def.in as typeof node;
        break;
      case 'optional':
      case 'nullable':
      case 'default':
      case 'readonly':
      case 'prefault':
        node = def.innerType as typeof node;
        break;
      default:
        return null;
    }
  }
  return null;
}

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

/** Varsayılanın üzerine fark: nesne alanları tek tek, diğerleri (kayıt, dizi, sayıl) bütün. */
export function mergeValue(
  schema: z.ZodType | undefined,
  base: unknown,
  override: unknown,
): unknown {
  if (override === undefined) return base;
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
  const shape = objectShape(schema);
  if (shape && isPlain(base) && isPlain(value)) {
    const out: Plain = {};
    for (const [key, item] of Object.entries(value)) {
      const diff = diffValue(shape[key], base[key], item);
      if (diff !== undefined) out[key] = diff;
    }
    return Object.keys(out).length ? out : undefined;
  }
  return equal(base, value) ? undefined : value;
}

/** Şemada olmayan alanlar (yazım hatası sessizce atılmasın). */
function unknownPaths(schema: z.ZodType | undefined, value: unknown, prefix: string): string[] {
  const shape = objectShape(schema);
  if (!shape || !isPlain(value)) return [];
  return Object.entries(value).flatMap(([key, item]) =>
    key in shape ? unknownPaths(shape[key], item, `${prefix}.${key}`) : [`${prefix}.${key}`],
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
    for (const path of unknownPaths(schema, value, section)) {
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
