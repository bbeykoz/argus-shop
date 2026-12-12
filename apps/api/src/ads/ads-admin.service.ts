import { randomUUID } from 'node:crypto';
import {
  AD_FORMATS,
  AD_SLOT_FORMATS,
  getMarketConfig,
  type AdFormat,
  type AdSlot,
} from '@argus/config';
import type { MessageKey } from '@argus/i18n';
import { decodeId, encodeId, type Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import sharp from 'sharp';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import type { AdCampaign, AdCampaignStatus, AdCreative } from '../generated/prisma/client.js';
import { addDays } from '../finance/finance-dashboard.service.js';
import { dayStart } from '../finance-reports/report-context.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { localDate } from '../orders/deadlines.js';
import { MAX_INPUT_PIXELS } from '../listings/image-processor.js';
import { PhishingBlocklist } from '../phishing/phishing-blocklist.service.js';
import { normalizeHost } from '../phishing/domain-names.js';
import { StorageService } from '../storage/storage.service.js';
import { AdsService } from './ads.service.js';

export const AD_IMAGE_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
} as const;
export type AdImageType = keyof typeof AD_IMAGE_TYPES;
/** Reklam görseli en çok 2 MB (yüksek çözünürlüklü 970×250 dahil). */
export const MAX_AD_IMAGE_BYTES = 2 * 1024 * 1024;
export const AD_PAGE_SIZE = 20;
const WEBP_QUALITY = 85;

export interface CampaignInput {
  readonly name: string;
  readonly advertiser: string;
  readonly payer?: string | null | undefined;
  readonly contractRef?: string | null | undefined;
  /** Marketin yerel günü (`yyyy-aa-gg`), dahil. */
  readonly startDay: string;
  /** Marketin yerel günü (`yyyy-aa-gg`), dahil: kampanya ertesi günün başında biter. */
  readonly endDay: string;
  readonly weight: number;
  readonly impressionCap?: number | null | undefined;
  readonly slots: readonly AdSlot[];
  readonly categoryKeys: readonly string[];
  readonly locales: readonly string[];
}

export interface CreativeInput {
  readonly key: string;
  readonly format: AdFormat;
  readonly locale?: string | null | undefined;
  readonly alt: string;
  readonly targetUrl: string;
}

const error = (key: MessageKey, status = HttpStatus.UNPROCESSABLE_ENTITY) =>
  new AppException(key, status);
const notFound = () => error('common.errors.notFound', HttpStatus.NOT_FOUND);
const day = (date: Date) => date.toISOString().slice(0, 10);

/** Görsel biçime uyar mı: tam boyut ya da iki katı. */
export function fitsFormat(format: AdFormat, width: number, height: number): boolean {
  const size = AD_FORMATS[format];
  return [1, 2].some((scale) => width === size.width * scale && height === size.height * scale);
}

/** Hedef adres: yalnızca https, kimlik bilgisi içermeyen, bilinen sahte alan adı olmayan. */
export function targetUrlProblem(url: string): 'invalid' | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return 'invalid';
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return 'invalid';
  return null;
}

/**
 * Reklam kampanyalarının yönetimi (Faz 8g, ADR-0059): yönetici kampanyayı, yerlerini,
 * kategorilerini ve görsellerini girer; her değişiklik denetim kaydına yazılır. Kampanya yalnızca
 * marketin doğrudan satış yerlerine hedeflenebilir; reklam ağının yerleri bu ekrandan
 * etkilenmez.
 */
@Injectable()
export class AdsAdminService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    private readonly blocklist: PhishingBlocklist,
    private readonly ads: AdsService,
  ) {}

  /** Yönetim ekranının seçenekleri: doğrudan yerler, biçimleri ve diller. */
  options(market: Market) {
    const config = getMarketConfig(market);
    return {
      slots: Object.entries(config.ads.slots)
        .filter(([, source]) => source === 'DIRECT')
        .map(([slot]) => ({ slot, ...AD_SLOT_FORMATS[slot as AdSlot] })),
      networkSlots: Object.entries(config.ads.slots)
        .filter(([, source]) => source === 'NETWORK')
        .map(([slot]) => slot),
      formats: AD_FORMATS,
      locales: config.supportedLocales,
    };
  }

  async list(market: Market, status: AdCampaignStatus | null, page: number) {
    const db = this.databases.db(market);
    const where = status ? { status } : { status: { not: 'ARCHIVED' as const } };
    const rows = await db.adCampaign.findMany({
      where,
      orderBy: [{ startsAt: 'desc' }, { id: 'desc' }],
      skip: page * AD_PAGE_SIZE,
      take: AD_PAGE_SIZE + 1,
    });
    const items = rows.slice(0, AD_PAGE_SIZE);
    const totals = await this.totals(
      market,
      items.map((row) => row.id),
    );
    return {
      items: items.map((row) => ({ ...this.summary(market, row), ...totals.get(row.id) })),
      hasMore: rows.length > AD_PAGE_SIZE,
    };
  }

  async detail(market: Market, publicId: string) {
    const campaign = await this.find(market, publicId);
    const db = this.databases.db(market);
    const creatives = await db.adCreative.findMany({
      where: { campaignId: campaign.id, removedAt: null },
      orderBy: { createdAt: 'asc' },
    });
    const totals = await this.totals(market, [campaign.id]);
    return {
      ...this.summary(market, campaign),
      ...totals.get(campaign.id),
      creatives: creatives.map((creative) => this.creativeView(market, creative)),
      missingFormats: this.missingFormats(campaign, creatives),
    };
  }

  async create(market: Market, input: CampaignInput, actor: AuthUser, meta: RequestMeta) {
    await this.validate(market, input);
    const db = this.databases.db(market);
    const campaign = await db.$transaction(async (tx) => {
      const created = await tx.adCampaign.create({
        data: { ...this.data(market, input), createdById: actor.userId },
      });
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.adCampaignCreated,
        actorId: actor.userId,
        targetId: created.id,
        meta,
        metadata: { name: input.name, advertiser: input.advertiser },
      });
      return created;
    });
    return this.detail(market, encodeId(market, campaign.id));
  }

  async update(
    market: Market,
    publicId: string,
    input: CampaignInput,
    actor: AuthUser,
    meta: RequestMeta,
  ) {
    const campaign = await this.find(market, publicId);
    if (campaign.status === 'ARCHIVED')
      throw error('admin.ads.errors.archived', HttpStatus.CONFLICT);
    await this.validate(market, input);
    const db = this.databases.db(market);
    await db.$transaction(async (tx) => {
      await tx.adCampaign.update({ where: { id: campaign.id }, data: this.data(market, input) });
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.adCampaignUpdated,
        actorId: actor.userId,
        targetId: campaign.id,
        meta,
      });
    });
    this.ads.invalidate(market);
    return this.detail(market, publicId);
  }

  /**
   * Durum: yayına almak için her yerin masaüstü biçiminde en az bir görsel gerekir. Arşivlenen
   * kampanya geri açılmaz.
   */
  async setStatus(
    market: Market,
    publicId: string,
    status: Exclude<AdCampaignStatus, 'DRAFT'>,
    actor: AuthUser,
    meta: RequestMeta,
  ) {
    const campaign = await this.find(market, publicId);
    if (campaign.status === 'ARCHIVED')
      throw error('admin.ads.errors.archived', HttpStatus.CONFLICT);
    const db = this.databases.db(market);
    if (status === 'ACTIVE') {
      const creatives = await db.adCreative.findMany({
        where: { campaignId: campaign.id, removedAt: null },
      });
      if (this.missingFormats(campaign, creatives).length > 0) {
        throw error('admin.ads.errors.missingCreatives', HttpStatus.CONFLICT);
      }
    }
    await db.$transaction(async (tx) => {
      await tx.adCampaign.update({ where: { id: campaign.id }, data: { status } });
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.adCampaignStatus,
        actorId: actor.userId,
        targetId: campaign.id,
        meta,
        metadata: { from: campaign.status, to: status },
      });
    });
    this.ads.invalidate(market);
    return this.detail(market, publicId);
  }

  /** Görsel için süreli, imzalı yükleme adresi. */
  async createUpload(market: Market, publicId: string, contentType: string, size: number) {
    const campaign = await this.find(market, publicId);
    if (!(contentType in AD_IMAGE_TYPES) || size <= 0 || size > MAX_AD_IMAGE_BYTES) {
      throw error('admin.ads.errors.image');
    }
    const extension = AD_IMAGE_TYPES[contentType as AdImageType];
    const key = `${this.uploadPrefix(market, campaign.id)}${randomUUID()}.${extension}`;
    return this.storage.createUpload(key, contentType, size);
  }

  /**
   * Yüklenen görseli doğrular (biçim boyutu, gerçek görsel), WebP'ye çevirip herkese açık
   * depoya yazar. Hedef adres https olmalı ve bilinen sahte alan adı olmamalı.
   */
  async addCreative(
    market: Market,
    publicId: string,
    input: CreativeInput,
    actor: AuthUser,
    meta: RequestMeta,
  ) {
    const campaign = await this.find(market, publicId);
    if (campaign.status === 'ARCHIVED')
      throw error('admin.ads.errors.archived', HttpStatus.CONFLICT);
    const config = getMarketConfig(market);
    if (input.locale && !(config.supportedLocales as readonly string[]).includes(input.locale)) {
      throw error('admin.ads.errors.locale');
    }
    await this.assertTarget(input.targetUrl);
    const prefix = this.uploadPrefix(market, campaign.id);
    if (!input.key.startsWith(prefix) || input.key.slice(prefix.length).includes('/')) {
      throw error('admin.ads.errors.image');
    }
    const object = await this.storage.head(input.key);
    if (!object || !(object.contentType in AD_IMAGE_TYPES) || object.size > MAX_AD_IMAGE_BYTES) {
      throw error('admin.ads.errors.image');
    }
    const bytes = await this.storage.get(input.key, MAX_AD_IMAGE_BYTES);
    const { webp, width, height } = await this.process(bytes, input.format);
    const id = randomUUID();
    const imageKey = `public/ads/${market.toLowerCase()}/${id}.webp`;
    await this.storage.put(imageKey, webp, 'image/webp', 'public, max-age=31536000, immutable');
    await this.storage.delete(input.key);
    const db = this.databases.db(market);
    await db.$transaction(async (tx) => {
      await tx.adCreative.create({
        data: {
          id,
          campaignId: campaign.id,
          format: input.format,
          locale: input.locale ?? null,
          imageKey,
          width,
          height,
          alt: input.alt,
          targetUrl: input.targetUrl,
        },
      });
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.adCreativeAdded,
        actorId: actor.userId,
        targetId: campaign.id,
        meta,
        metadata: { creativeId: id, format: input.format, targetUrl: input.targetUrl },
      });
    });
    this.ads.invalidate(market);
    return this.detail(market, publicId);
  }

  /** Görsel seçimden çıkar; istatistikleri için satır ve dosya kalır. */
  async removeCreative(
    market: Market,
    publicId: string,
    creativeId: string,
    actor: AuthUser,
    meta: RequestMeta,
  ) {
    const campaign = await this.find(market, publicId);
    const decoded = decodeId(creativeId);
    if (decoded?.market !== market) throw notFound();
    const db = this.databases.db(market);
    await db.$transaction(async (tx) => {
      const { count } = await tx.adCreative.updateMany({
        where: { id: decoded.uuid, campaignId: campaign.id, removedAt: null },
        data: { removedAt: new Date() },
      });
      if (count === 0) throw notFound();
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.adCreativeRemoved,
        actorId: actor.userId,
        targetId: campaign.id,
        meta,
        metadata: { creativeId: decoded.uuid },
      });
    });
    this.ads.invalidate(market);
    return this.detail(market, publicId);
  }

  /** Kampanyanın günlük gösterim ve tıklamaları (yer ayrıntılı). */
  async stats(market: Market, publicId: string) {
    const campaign = await this.find(market, publicId);
    const rows = await this.databases.db(market).adDailyStat.groupBy({
      by: ['day', 'slot'],
      where: { campaignId: campaign.id },
      _sum: { impressions: true, clicks: true },
      orderBy: [{ day: 'desc' }, { slot: 'asc' }],
      take: 400,
    });
    return {
      items: rows.map((row) => ({
        day: day(row.day),
        slot: row.slot,
        impressions: row._sum.impressions ?? 0,
        clicks: row._sum.clicks ?? 0,
      })),
    };
  }

  private async process(bytes: Uint8Array, format: AdFormat) {
    let metadata: Awaited<ReturnType<ReturnType<typeof sharp>['metadata']>>;
    try {
      metadata = await sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
    } catch {
      throw error('admin.ads.errors.image');
    }
    const { width, height } = metadata;
    if (!width || !height || !['jpeg', 'png', 'webp'].includes(metadata.format ?? '')) {
      throw error('admin.ads.errors.image');
    }
    if (!fitsFormat(format, width, height)) throw error('admin.ads.errors.imageSize');
    const webp = await sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS })
      .rotate()
      .webp({ quality: WEBP_QUALITY })
      .toBuffer();
    return { webp: new Uint8Array(webp), width, height };
  }

  private async assertTarget(url: string): Promise<void> {
    if (targetUrlProblem(url)) throw error('admin.ads.errors.targetUrl');
    const host = normalizeHost(url);
    if (!host || (await this.blocklist.match(host))) throw error('admin.ads.errors.targetUrl');
  }

  private async validate(market: Market, input: CampaignInput): Promise<void> {
    const config = getMarketConfig(market);
    if (input.endDay < input.startDay) throw error('admin.ads.errors.period');
    if (input.slots.some((slot) => config.ads.slots[slot] !== 'DIRECT')) {
      throw error('admin.ads.errors.slot');
    }
    if (input.locales.some((l) => !(config.supportedLocales as readonly string[]).includes(l))) {
      throw error('admin.ads.errors.locale');
    }
    if (input.categoryKeys.length > 0) {
      const found = await this.databases.db(market).category.count({
        where: { key: { in: [...input.categoryKeys] } },
      });
      if (found !== new Set(input.categoryKeys).size) throw error('admin.ads.errors.category');
    }
  }

  private data(market: Market, input: CampaignInput) {
    const { timeZone } = getMarketConfig(market);
    return {
      name: input.name,
      advertiser: input.advertiser,
      payer: input.payer || null,
      contractRef: input.contractRef || null,
      startsAt: dayStart(input.startDay, timeZone),
      endsAt: dayStart(addDays(input.endDay, 1), timeZone),
      weight: input.weight,
      impressionCap: input.impressionCap ?? null,
      slots: [...new Set(input.slots)],
      categoryKeys: [...new Set(input.categoryKeys)],
      locales: [...new Set(input.locales)],
    };
  }

  /** Yerlerin masaüstü biçimlerinden görseli olmayanlar. */
  private missingFormats(campaign: AdCampaign, creatives: readonly AdCreative[]): AdFormat[] {
    const needed = new Set(campaign.slots.map((slot) => AD_SLOT_FORMATS[slot].desktop));
    const present = new Set(creatives.map((c) => c.format));
    return [...needed].filter((format) => !present.has(format));
  }

  private async totals(market: Market, ids: readonly string[]) {
    if (ids.length === 0) return new Map<string, { impressions: number; clicks: number }>();
    const rows = await this.databases.db(market).adDailyStat.groupBy({
      by: ['campaignId'],
      where: { campaignId: { in: [...ids] } },
      _sum: { impressions: true, clicks: true },
    });
    const totals = new Map(
      rows.map((row) => [
        row.campaignId,
        { impressions: row._sum.impressions ?? 0, clicks: row._sum.clicks ?? 0 },
      ]),
    );
    return new Map(ids.map((id) => [id, totals.get(id) ?? { impressions: 0, clicks: 0 }]));
  }

  private summary(market: Market, row: AdCampaign) {
    return {
      id: encodeId(market, row.id),
      name: row.name,
      advertiser: row.advertiser,
      payer: row.payer,
      contractRef: row.contractRef,
      status: row.status,
      startsAt: row.startsAt.toISOString(),
      endsAt: row.endsAt.toISOString(),
      startDay: localDate(row.startsAt, getMarketConfig(market).timeZone),
      endDay: addDays(localDate(row.endsAt, getMarketConfig(market).timeZone), -1),
      weight: row.weight,
      impressionCap: row.impressionCap,
      slots: row.slots,
      categoryKeys: row.categoryKeys,
      locales: row.locales,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private creativeView(market: Market, creative: AdCreative) {
    return {
      id: encodeId(market, creative.id),
      format: creative.format,
      locale: creative.locale,
      url: this.storage.publicUrl(creative.imageKey),
      width: creative.width,
      height: creative.height,
      alt: creative.alt,
      targetUrl: creative.targetUrl,
      createdAt: creative.createdAt.toISOString(),
    };
  }

  private uploadPrefix(market: Market, campaignId: string) {
    return `uploads/ads/${market.toLowerCase()}/${campaignId}/`;
  }

  private async find(market: Market, publicId: string): Promise<AdCampaign> {
    const decoded = decodeId(publicId);
    if (decoded?.market !== market) throw notFound();
    const row = await this.databases
      .db(market)
      .adCampaign.findUnique({ where: { id: decoded.uuid } });
    if (!row) throw notFound();
    return row;
  }
}
