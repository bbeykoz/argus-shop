import { AD_SLOT_FORMATS, type AdFormat, type AdSlot } from '@argus/config';

/** Seçim için bellekteki etkin kampanya (yalnızca gereken alanlar). */
export interface LiveCampaign {
  readonly id: string;
  readonly advertiser: string;
  readonly payer: string | null;
  readonly weight: number;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly impressionCap: number | null;
  /** Kampanyanın şimdiye kadarki toplam gösterimi (önbellek anında). */
  readonly impressions: number;
  readonly slots: readonly AdSlot[];
  readonly categoryKeys: readonly string[];
  readonly locales: readonly string[];
  readonly creatives: readonly LiveCreative[];
}

export interface LiveCreative {
  readonly id: string;
  readonly format: AdFormat;
  readonly locale: string | null;
  readonly imageKey: string;
  readonly alt: string;
}

/** Reklamın neden gösterildiği (DSA md. 26/1-d): yalnızca bağlam, profil yok. */
export type AdReason = 'PLACEMENT' | 'CATEGORY' | 'LANGUAGE';

export interface AdChoice {
  readonly campaign: LiveCampaign;
  readonly desktop: LiveCreative;
  readonly mobile: LiveCreative | null;
  readonly reasons: readonly AdReason[];
}

export interface AdContext {
  readonly slot: AdSlot;
  readonly locale: string;
  /** Sayfanın kategori anahtarı (`vehicles.cars`); kategorisiz sayfada `null`. */
  readonly categoryKey: string | null;
  readonly now: Date;
}

/** Kampanya kategorisi sayfanın kategorisi ya da onun atasıysa eşleşir. */
export function categoryMatches(targets: readonly string[], pageKey: string | null): boolean {
  if (targets.length === 0) return true;
  if (!pageKey) return false;
  return targets.some((target) => pageKey === target || pageKey.startsWith(`${target}.`));
}

/** Biçime uyan görsel: önce sayfanın dili, sonra dilsiz görsel. */
export function creativeFor(
  creatives: readonly LiveCreative[],
  format: AdFormat,
  locale: string,
): LiveCreative | null {
  const fitting = creatives.filter((c) => c.format === format);
  return fitting.find((c) => c.locale === locale) ?? fitting.find((c) => c.locale === null) ?? null;
}

/** Kampanyanın bu bağlamdaki seçeneği; uymuyorsa `null`. */
export function candidate(campaign: LiveCampaign, context: AdContext): AdChoice | null {
  if (!campaign.slots.includes(context.slot)) return null;
  if (campaign.startsAt > context.now || campaign.endsAt <= context.now) return null;
  if (campaign.impressionCap !== null && campaign.impressions >= campaign.impressionCap) {
    return null;
  }
  if (campaign.locales.length > 0 && !campaign.locales.includes(context.locale)) return null;
  if (!categoryMatches(campaign.categoryKeys, context.categoryKey)) return null;
  const formats = AD_SLOT_FORMATS[context.slot];
  const desktop = creativeFor(campaign.creatives, formats.desktop, context.locale);
  if (!desktop) return null;
  const mobile = formats.mobile
    ? creativeFor(campaign.creatives, formats.mobile, context.locale)
    : null;
  const reasons: AdReason[] = ['PLACEMENT'];
  if (campaign.categoryKeys.length > 0) reasons.push('CATEGORY');
  if (campaign.locales.length > 0) reasons.push('LANGUAGE');
  return { campaign, desktop, mobile, reasons };
}

/**
 * Ağırlığa göre, yerine koymadan en çok `count` farklı kampanya seçer. `random` [0, 1) üretir
 * (testte sabitlenir).
 */
export function pickAds(
  campaigns: readonly LiveCampaign[],
  context: AdContext,
  count: number,
  random: () => number = Math.random,
): AdChoice[] {
  const pool = campaigns
    .map((campaign) => candidate(campaign, context))
    .filter((choice): choice is AdChoice => choice !== null);
  const picked: AdChoice[] = [];
  while (picked.length < count && pool.length > 0) {
    const total = pool.reduce((sum, choice) => sum + choice.campaign.weight, 0);
    let roll = random() * total;
    let index = pool.findIndex((choice) => (roll -= choice.campaign.weight) < 0);
    if (index < 0) index = pool.length - 1;
    picked.push(...pool.splice(index, 1));
  }
  return picked;
}
