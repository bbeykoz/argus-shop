import { AD_FORMAT_NAMES, AD_SLOTS, type AdFormat, type AdSlot } from '@argus/config';
import { decodeId, type Market } from '@argus/types';
import type { FieldCode } from './penalties';

/** Doğrudan satılan reklam kampanyaları (ADMIN, Faz 8g, ADR-0059). */
export const AD_CAMPAIGN_STATUSES = ['DRAFT', 'ACTIVE', 'PAUSED', 'ARCHIVED'] as const;
export type AdCampaignStatus = (typeof AD_CAMPAIGN_STATUSES)[number];
export { AD_FORMAT_NAMES, AD_SLOTS };
export type { AdFormat, AdSlot };

export interface AdCampaign {
  readonly id: string;
  readonly name: string;
  readonly advertiser: string;
  readonly payer: string | null;
  readonly contractRef: string | null;
  readonly status: AdCampaignStatus;
  /** Marketin yerel takvim günleri (`yyyy-aa-gg`), ikisi de dahil. */
  readonly startDay: string;
  readonly endDay: string;
  readonly weight: number;
  readonly impressionCap: number | null;
  readonly slots: readonly AdSlot[];
  readonly categoryKeys: readonly string[];
  readonly locales: readonly string[];
  readonly impressions: number;
  readonly clicks: number;
  readonly createdAt: string;
}

export interface AdCreative {
  readonly id: string;
  readonly format: AdFormat;
  readonly locale: string | null;
  readonly url: string;
  readonly width: number;
  readonly height: number;
  readonly alt: string;
  readonly targetUrl: string;
  readonly createdAt: string;
}

export interface AdCampaignDetail extends AdCampaign {
  readonly creatives: readonly AdCreative[];
  readonly missingFormats: readonly AdFormat[];
}

export interface AdOptions {
  readonly slots: readonly {
    readonly slot: AdSlot;
    readonly desktop: AdFormat;
    readonly mobile: AdFormat | null;
  }[];
  readonly networkSlots: readonly AdSlot[];
  readonly formats: Readonly<Record<AdFormat, { readonly width: number; readonly height: number }>>;
  readonly locales: readonly string[];
}

export interface AdStatRow {
  readonly day: string;
  readonly slot: AdSlot;
  readonly impressions: number;
  readonly clicks: number;
}

/** Liste süzgeci: durum yoksa arşiv dışındakiler (API varsayılanı). */
export function campaignStatusOf(value: unknown): AdCampaignStatus | null {
  return AD_CAMPAIGN_STATUSES.find((s) => s === value) ?? null;
}

export function isCampaignOf(id: string, market: Market): boolean {
  return decodeId(id)?.market === market;
}

/** Tıklama oranı yüzde olarak, iki ondalıkla; gösterim yoksa `null`. */
export function clickRate(impressions: number, clicks: number): number | null {
  return impressions > 0 ? Math.round((clicks / impressions) * 10_000) / 100 : null;
}

/** API ile aynı sınırlar. */
export const CAMPAIGN_LIMITS = {
  name: [2, 120],
  advertiser: [2, 200],
  payer: [0, 200],
  contractRef: [0, 100],
  categoryKey: [1, 100],
  alt: [2, 200],
  targetUrl: [10, 2000],
} as const;
export const MAX_CATEGORY_KEYS = 50;
export const MAX_WEIGHT = 100;
export const MAX_IMPRESSION_CAP = 2_000_000_000;

type Parsed<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly fields: Readonly<Record<string, FieldCode>> };

const text = (form: FormData, name: string) => String(form.get(name) ?? '').trim();
const length = (value: string, [min, max]: readonly [number, number]): FieldCode | null =>
  value.length < min ? 'too_small' : value.length > max ? 'too_big' : null;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export interface CampaignInput {
  readonly name: string;
  readonly advertiser: string;
  readonly payer: string | null;
  readonly contractRef: string | null;
  readonly startDay: string;
  readonly endDay: string;
  readonly weight: number;
  readonly impressionCap: number | null;
  readonly slots: readonly AdSlot[];
  readonly categoryKeys: readonly string[];
  readonly locales: readonly string[];
}

/** Tam sayı alanı; boşsa `null`, geçersizse `undefined`. */
function integer(value: string, min: number, max: number): number | null | undefined {
  if (!value) return null;
  const number = Number(value);
  return Number.isInteger(number) && number >= min && number <= max ? number : undefined;
}

/**
 * Kampanya formu. Kategori anahtarları virgül veya satırla ayrılır (`digital.epin`); alt
 * kategoriler kapsanır. Yer ve dil kuralları (yalnızca doğrudan yerler, marketin dilleri) API'de.
 */
export function parseCampaign(form: FormData): Parsed<CampaignInput> {
  const fields: Record<string, FieldCode> = {};
  const values = {
    name: text(form, 'name'),
    advertiser: text(form, 'advertiser'),
    payer: text(form, 'payer'),
    contractRef: text(form, 'contractRef'),
  };
  for (const [name, value] of Object.entries(values)) {
    const error = length(value, CAMPAIGN_LIMITS[name as keyof typeof values]);
    if (error) fields[name] = error;
  }
  const startDay = text(form, 'startDay');
  const endDay = text(form, 'endDay');
  if (!ISO_DAY.test(startDay)) fields.startDay = 'invalid_type';
  if (!ISO_DAY.test(endDay)) fields.endDay = 'invalid_type';
  else if (ISO_DAY.test(startDay) && endDay < startDay) fields.endDay = 'too_small';
  const weight = integer(text(form, 'weight'), 1, MAX_WEIGHT);
  if (weight === null || weight === undefined) fields.weight = 'invalid_type';
  const impressionCap = integer(text(form, 'impressionCap'), 1, MAX_IMPRESSION_CAP);
  if (impressionCap === undefined) fields.impressionCap = 'invalid_type';
  const slots = form.getAll('slots').filter((v): v is AdSlot => AD_SLOTS.includes(v as AdSlot));
  if (slots.length === 0) fields.slots = 'too_small';
  const categoryKeys = [
    ...new Set(
      text(form, 'categoryKeys')
        .split(/[\s,]+/)
        .filter(Boolean),
    ),
  ];
  if (categoryKeys.length > MAX_CATEGORY_KEYS) fields.categoryKeys = 'too_big';
  else if (categoryKeys.some((key) => length(key, CAMPAIGN_LIMITS.categoryKey))) {
    fields.categoryKeys = 'invalid_type';
  }
  const locales = form.getAll('locales').map(String).filter(Boolean);
  if (Object.keys(fields).length > 0 || !weight || impressionCap === undefined) {
    return { ok: false, fields };
  }
  return {
    ok: true,
    value: {
      name: values.name,
      advertiser: values.advertiser,
      payer: values.payer || null,
      contractRef: values.contractRef || null,
      startDay,
      endDay,
      weight,
      impressionCap,
      slots: [...new Set(slots)],
      categoryKeys,
      locales: [...new Set(locales)],
    },
  };
}

export interface CreativeInput {
  readonly format: AdFormat;
  readonly locale: string | null;
  readonly alt: string;
  readonly targetUrl: string;
}

/** Görsel formu (dosya ayrıca yüklenir). Boyut, tür ve hedef adres güvenliği API'de. */
export function parseCreative(form: FormData): Parsed<CreativeInput> {
  const fields: Record<string, FieldCode> = {};
  const format = AD_FORMAT_NAMES.find((f) => f === form.get('format'));
  if (!format) fields.format = 'invalid_type';
  const alt = text(form, 'alt');
  const altError = length(alt, CAMPAIGN_LIMITS.alt);
  if (altError) fields.alt = altError;
  const targetUrl = text(form, 'targetUrl');
  const urlError = length(targetUrl, CAMPAIGN_LIMITS.targetUrl);
  if (urlError) fields.targetUrl = urlError;
  else if (!targetUrl.startsWith('https://')) fields.targetUrl = 'invalid_type';
  if (!format || Object.keys(fields).length > 0) return { ok: false, fields };
  return { ok: true, value: { format, locale: text(form, 'locale') || null, alt, targetUrl } };
}
