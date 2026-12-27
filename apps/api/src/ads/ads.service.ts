import { createHash } from 'node:crypto';
import { AD_FORMATS, AD_SLOTS, getMarketConfig, type AdSlot } from '@argus/config';
import type { Market } from '@argus/types';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { RequestMeta } from '../common/request-meta.js';
import { ENV, type Env } from '../config/env.js';
import type { RequestContext } from '../context/request-context.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { RedisService } from '../infra/redis.service.js';
import { localDate } from '../orders/deadlines.js';
import { StorageService } from '../storage/storage.service.js';
import { pickAds, type AdChoice, type LiveCampaign, type LiveCreative } from './ad-selection.js';
import { AD_TOKEN_SECONDS, signAdToken, verifyAdToken, type AdTokenPayload } from './ad-token.js';

/** Tek istekte en çok bu kadar yer ve gösterim jetonu. */
export const MAX_SLOTS_PER_REQUEST = 10;
/** Aynı cihazdan aynı reklama tıklama bu kadar saniyede bir sayılır. */
const CLICK_DEDUPE_SECONDS = 10;
/** Kategori anahtarı önbelleği (katalog nadiren değişir). */
const CATEGORY_CACHE_MS = 10 * 60_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SQUARE_SLOTS: readonly AdSlot[] = ['DIGITAL_SQUARE_ABOVE', 'DIGITAL_SQUARE_BELOW'];

interface CampaignCache {
  readonly at: number;
  readonly campaigns: readonly LiveCampaign[];
}

/**
 * Doğrudan satılan reklamların sunumu (Faz 8g, ADR-0059). Yalnızca marketin `DIRECT` yerleri
 * doldurulur; reklam ağının yerlerine hiç dokunulmaz. Etkin kampanyalar örnek başına kısa süre
 * bellekte tutulur. Gösterim ve tıklama imzalı jetonla, cihaz başına tekilleştirilerek sayılır;
 * sayaçlar günlük ve kişisel veri içermez.
 */
@Injectable()
export class AdsService {
  private readonly logger = new Logger(AdsService.name);
  private readonly cache = new Map<Market, CampaignCache>();
  private readonly loading = new Map<Market, Promise<readonly LiveCampaign[]>>();
  private readonly categories = new Map<string, { key: string | null; at: number }>();

  constructor(
    private readonly databases: DatabaseRouter,
    private readonly storage: StorageService,
    private readonly redis: RedisService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Sayfadaki doğrudan reklam yerlerinin seçimi (yer başına bir; kare yerlerde birkaç). */
  async serve(ctx: RequestContext, slots: readonly AdSlot[], categoryId: string | null) {
    const config = getMarketConfig(ctx.market).ads;
    const direct = [...new Set(slots)].filter((slot) => config.slots[slot] === 'DIRECT');
    if (direct.length === 0) return { items: {} };
    const now = new Date();
    const [campaigns, categoryKey] = await Promise.all([
      this.live(ctx.market, now),
      categoryId ? this.categoryKey(ctx.market, categoryId) : Promise.resolve(null),
    ]);
    const expires = Math.floor(now.getTime() / 1000) + AD_TOKEN_SECONDS;
    const items: Partial<Record<AdSlot, ReturnType<AdsService['view']>[]>> = {};
    const used = new Set<string>();
    for (const slot of direct) {
      const count = SQUARE_SLOTS.includes(slot) ? config.squareCount : 1;
      // Aynı sayfada aynı kampanya iki yerde çıkmasın (yeterli kampanya varsa).
      // Yeterlilik bu yere uyan kampanyalarla ölçülür: başka yerin kampanyası yeri boş bırakmaz.
      const context = { slot, locale: ctx.locale, categoryKey, now };
      const fresh = pickAds(
        campaigns.filter((c) => !used.has(c.id)),
        context,
        count,
      );
      const picks = fresh.length > 0 ? fresh : pickAds(campaigns, context, count);
      for (const pick of picks) used.add(pick.campaign.id);
      items[slot] = picks.map((pick) => this.view(ctx.market, slot, pick, expires));
    }
    return { items };
  }

  /** Görülen reklamların gösterimi (istemci yarısı ekrana girince bildirir). */
  async impressions(ctx: RequestContext, tokens: readonly string[], meta: RequestMeta) {
    const config = getMarketConfig(ctx.market);
    const { impressionDedupeMinutes } = config.ads;
    let counted = 0;
    for (const token of tokens.slice(0, MAX_SLOTS_PER_REQUEST)) {
      const payload = this.verify(ctx.market, token);
      if (!payload) continue;
      const first = await this.once(
        `ad:imp:${ctx.market}:${this.viewer(meta)}:${payload.creativeId}:${payload.slot}`,
        impressionDedupeMinutes * 60,
      );
      if (!first) continue;
      await this.count(ctx.market, payload, 'impressions', localDate(new Date(), config.timeZone));
      counted += 1;
    }
    return { counted };
  }

  /** Tıklama: sayılır ve hedef adres döner. Jeton geçersizse `null` (istemci ana sayfaya döner). */
  async click(ctx: RequestContext, token: string, meta: RequestMeta) {
    const payload = this.verify(ctx.market, token);
    if (!payload) return null;
    const creative = await this.databases.db(ctx.market).adCreative.findUnique({
      where: { id: payload.creativeId },
      select: { targetUrl: true, campaignId: true },
    });
    if (!creative || creative.campaignId !== payload.campaignId) return null;
    const first = await this.once(
      `ad:click:${ctx.market}:${this.viewer(meta)}:${payload.creativeId}:${payload.slot}`,
      CLICK_DEDUPE_SECONDS,
    );
    if (first) {
      const { timeZone } = getMarketConfig(ctx.market);
      await this.count(ctx.market, payload, 'clicks', localDate(new Date(), timeZone));
    }
    return { url: creative.targetUrl };
  }

  /** Yönetim değişikliğinden sonra bu örneğin önbelleği hemen boşalır (diğerleri en geç TTL). */
  invalidate(market: Market): void {
    this.cache.delete(market);
  }

  private view(market: Market, slot: AdSlot, pick: AdChoice, expires: number) {
    // Boyut biçimin CSS boyutudur (görsel 2× olabilir); sayfa yerleşimi kaymasın diye verilir.
    const image = (creative: LiveCreative) => ({
      url: this.storage.publicUrl(creative.imageKey),
      alt: creative.alt,
      ...AD_FORMATS[creative.format],
    });
    return {
      token: signAdToken(this.env.AD_TOKEN_SECRET, {
        market,
        campaignId: pick.campaign.id,
        creativeId: pick.desktop.id,
        slot,
        expires,
      }),
      advertiser: pick.campaign.advertiser,
      payer: pick.campaign.payer,
      reasons: pick.reasons,
      desktop: image(pick.desktop),
      mobile: pick.mobile ? image(pick.mobile) : null,
    };
  }

  private verify(market: Market, token: string): AdTokenPayload | null {
    const payload = verifyAdToken(this.env.AD_TOKEN_SECRET, token);
    return payload?.market === market ? payload : null;
  }

  /** Cihazın kimliği yoksa IP + tarayıcı; özetlenir, saklanmaz (yalnızca Redis anahtarında). */
  private viewer(meta: RequestMeta): string {
    const source = meta.deviceId ?? `${meta.ip}|${meta.userAgent ?? ''}`;
    return createHash('sha256').update(source).digest('base64url').slice(0, 22);
  }

  /** İlk kez mi: Redis yoksa sayım yapılmaz (şişirmeye karşı kapalı başarısızlık). */
  private async once(key: string, seconds: number): Promise<boolean> {
    try {
      const client = await this.redis.ready();
      return (await client.set(key, '1', 'EX', seconds, 'NX')) === 'OK';
    } catch (error) {
      this.logger.warn(`Reklam sayımı atlandı (Redis): ${String(error)}`);
      return false;
    }
  }

  private async count(
    market: Market,
    payload: AdTokenPayload,
    field: 'impressions' | 'clicks',
    day: string,
  ): Promise<void> {
    const impressions = field === 'impressions' ? 1 : 0;
    const clicks = field === 'clicks' ? 1 : 0;
    await this.databases.db(market).$executeRaw`
      INSERT INTO "AdDailyStat" ("day", "creativeId", "slot", "campaignId", "impressions", "clicks")
      SELECT ${day}::date, c.id, ${payload.slot}::"AdSlot", c."campaignId", ${impressions}, ${clicks}
      FROM "AdCreative" c WHERE c.id = ${payload.creativeId}::uuid AND c."campaignId" = ${payload.campaignId}::uuid
      ON CONFLICT ("day", "creativeId", "slot") DO UPDATE SET
        "impressions" = "AdDailyStat"."impressions" + EXCLUDED."impressions",
        "clicks" = "AdDailyStat"."clicks" + EXCLUDED."clicks"`;
  }

  private async live(market: Market, now: Date): Promise<readonly LiveCampaign[]> {
    const ttl = getMarketConfig(market).ads.cacheSeconds * 1000;
    const cached = this.cache.get(market);
    if (cached && now.getTime() - cached.at < ttl) return cached.campaigns;
    let loading = this.loading.get(market);
    if (!loading) {
      loading = this.load(market, now).finally(() => this.loading.delete(market));
      this.loading.set(market, loading);
    }
    return loading;
  }

  private async load(market: Market, now: Date): Promise<readonly LiveCampaign[]> {
    const db = this.databases.db(market);
    const rows = await db.adCampaign.findMany({
      where: { status: 'ACTIVE', endsAt: { gt: now } },
      include: { creatives: { where: { removedAt: null } } },
    });
    const capped = rows.filter((row) => row.impressionCap !== null).map((row) => row.id);
    const totals =
      capped.length > 0
        ? await db.adDailyStat.groupBy({
            by: ['campaignId'],
            where: { campaignId: { in: capped } },
            _sum: { impressions: true },
          })
        : [];
    const impressions = new Map(totals.map((t) => [t.campaignId, t._sum.impressions ?? 0]));
    const campaigns = rows.map((row): LiveCampaign => ({
      id: row.id,
      advertiser: row.advertiser,
      payer: row.payer,
      weight: row.weight,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      impressionCap: row.impressionCap,
      impressions: impressions.get(row.id) ?? 0,
      slots: row.slots,
      categoryKeys: row.categoryKeys,
      locales: row.locales,
      creatives: row.creatives.map((c) => ({
        id: c.id,
        format: c.format,
        locale: c.locale,
        imageKey: c.imageKey,
        alt: c.alt,
      })),
    }));
    this.cache.set(market, { at: now.getTime(), campaigns });
    return campaigns;
  }

  private async categoryKey(market: Market, categoryId: string): Promise<string | null> {
    if (!UUID.test(categoryId)) return null;
    const cacheKey = `${market}:${categoryId}`;
    const cached = this.categories.get(cacheKey);
    if (cached && Date.now() - cached.at < CATEGORY_CACHE_MS) return cached.key;
    const row = await this.databases
      .db(market)
      .category.findUnique({ where: { id: categoryId }, select: { key: true } });
    const key = row?.key ?? null;
    if (this.categories.size > 5_000) this.categories.clear();
    this.categories.set(cacheKey, { key, at: Date.now() });
    return key;
  }
}

/** `HOME_TOP,SITE_POPUP` → bilinen yerler (en çok 10). */
export function parseSlots(value: unknown): AdSlot[] {
  if (typeof value !== 'string') return [];
  return value
    .split(',')
    .map((slot) => slot.trim())
    .filter((slot): slot is AdSlot => AD_SLOTS.includes(slot as AdSlot))
    .slice(0, MAX_SLOTS_PER_REQUEST);
}
