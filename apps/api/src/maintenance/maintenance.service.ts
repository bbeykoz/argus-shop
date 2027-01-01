import { getMarketConfig } from '@argus/config';
import type { Market } from '@argus/types';
import { Injectable } from '@nestjs/common';
import { DigitalRekeyService } from '../digital/digital-rekey.service.js';
import { HolidayService } from '../holiday/holiday.service.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { InvitesService, type InviteSweepResult } from '../invites/invites.service.js';
import { StorageService } from '../storage/storage.service.js';

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

/**
 * Yüklenip kayda bağlanmayan dosya bu kadar beklenir. İmzalı yükleme adresi 10 dakika geçerli;
 * kullanıcı yüklemeyi bitirip formu daha sonra gönderebilir.
 */
export const UPLOAD_GRACE_MS = 24 * 3_600_000;

/** Tarayıcının yüklediği, kayda bağlanınca işlenip silinen geçici dosyaların türleri. */
export const STAGING_KINDS = [
  'listings',
  'listing-videos',
  'disputes',
  'suggestions',
  'support',
  'messages',
  'reviews',
  'ads',
] as const;

export const stagingRoot = (kind: (typeof STAGING_KINDS)[number], market: Market) =>
  `uploads/${kind}/${market.toLowerCase()}/`;

/** Taranan önek: hangi nesneler aday ve hangileri hâlâ bir kayda bağlı. */
interface UploadRoot {
  readonly prefix: string;
  readonly matches?: (key: string) => boolean;
  /** Verilen anahtarlardan veritabanında karşılığı olanlar. */
  readonly referenced: (keys: string[]) => Promise<Iterable<string>>;
}

export interface MaintenanceResult extends InviteSweepResult {
  readonly promotionPurchasesExpired: number;
  readonly storePurchasesExpired: number;
  readonly paymentWebhooksPruned: number;
  readonly shippingWebhooksPruned: number;
  readonly digitalRekeyed: number;
  readonly digitalRekeyFailed: number;
  readonly holidaysEnded: number;
  readonly boardsPruned: number;
}

export interface UploadSweepResult {
  readonly scanned: number;
  readonly deleted: number;
}

const none = async (): Promise<string[]> => [];

/**
 * Arka plan temizliği (ADR-0086). Her adım koşullu günceller veya siler; iş tekrar çalıştırılabilir.
 *
 * - Ödeme sayfasında bırakılan kartlı doping ve mağaza alımı süre dolunca `FAILED` olur. Geç gelen
 *   ödeme bildirimi alımı yine `PAID` yapar (ödeme işleme yalnızca `PAID` kaydı atlar).
 * - İşlenmiş ham ödeme ve kargo bildirimleri saklama süresi dolunca silinir. Hatalı veya
 *   işlenmemiş bildirim kalır.
 * - Dijital kod anahtarı döndürülmüşse eski anahtarla yazılmış kayıtlar yeniden şifrelenir
 *   (ADR-0087).
 * - Dönüş günü gelen satıcının tatili kapanır, bekleyenlere haber verilir (ADR-0136).
 * - Süresi dolan "Birlikte seçelim" listeleri oylarıyla silinir (ADR-0143).
 * - Süresi gelen davetlerin ödül kuponları verilir (ADR-0120).
 * - Yüklenip hiçbir kayda bağlanmayan dosyalar silinir. Depolamanın yaşam döngüsü kuralına
 *   bağlı kalınmaz (ADR-0008): kural sağlayıcıya göre değişir ve kayda bağlılığı bilmez.
 */
@Injectable()
export class MaintenanceService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly storage: StorageService,
    private readonly rekey: DigitalRekeyService,
    private readonly invites: InvitesService,
    private readonly holidays: HolidayService,
  ) {}

  async sweep(market: Market, now = new Date()): Promise<MaintenanceResult> {
    const config = getMarketConfig(market);
    const db = this.databases.db(market);
    const unpaid = {
      status: 'PENDING',
      method: 'CARD',
      createdAt: {
        lt: new Date(now.getTime() - config.payments.timers.paymentMinutes * MINUTE_MS),
      },
    } as const;
    const { count: promotionPurchasesExpired } = await db.promotionPurchase.updateMany({
      where: unpaid,
      data: { status: 'FAILED' },
    });
    const { count: storePurchasesExpired } = await db.storePurchase.updateMany({
      where: unpaid,
      data: { status: 'FAILED' },
    });
    const { count: paymentWebhooksPruned } = await db.paymentWebhookEvent.deleteMany({
      where: {
        processedAt: {
          lt: new Date(now.getTime() - config.payments.webhookRetentionDays * DAY_MS),
        },
      },
    });
    const { count: shippingWebhooksPruned } = await db.shippingWebhookEvent.deleteMany({
      where: {
        processedAt: {
          lt: new Date(now.getTime() - config.shipping.webhookRetentionDays * DAY_MS),
        },
      },
    });
    const { count: boardsPruned } = await db.choiceBoard.deleteMany({
      where: { expiresAt: { lte: now } },
    });
    const rekey = await this.rekey.rekey(market);
    return {
      promotionPurchasesExpired,
      storePurchasesExpired,
      paymentWebhooksPruned,
      shippingWebhooksPruned,
      digitalRekeyed: rekey.rekeyed,
      digitalRekeyFailed: rekey.failed,
      boardsPruned,
      holidaysEnded: await this.holidays.end(market, now),
      ...(await this.invites.sweep(market, now)),
    };
  }

  /** Marketin yüklemelerini tarar; süresi geçmiş ve kayda bağlı olmayanları siler. */
  async sweepUploads(market: Market, now = new Date()): Promise<UploadSweepResult> {
    const before = now.getTime() - UPLOAD_GRACE_MS;
    let scanned = 0;
    let deleted = 0;
    for (const root of this.roots(market)) {
      for await (const page of this.storage.list(root.prefix)) {
        scanned += page.length;
        const candidates = page
          .filter((o) => o.lastModified.getTime() < before && (root.matches?.(o.key) ?? true))
          .map((o) => o.key);
        if (candidates.length === 0) continue;
        const kept = new Set(await root.referenced(candidates));
        for (const key of candidates) {
          if (kept.has(key)) continue;
          await this.storage.delete(key);
          deleted++;
        }
      }
    }
    return { scanned, deleted };
  }

  private roots(market: Market): UploadRoot[] {
    const db = this.databases.db(market);
    const m = market.toLowerCase();
    const queued: Partial<Record<(typeof STAGING_KINDS)[number], UploadRoot['referenced']>> = {
      listings: async (keys) =>
        (
          await db.listingPhoto.findMany({
            where: { uploadKey: { in: keys } },
            select: { uploadKey: true },
          })
        ).flatMap((p) => (p.uploadKey ? [p.uploadKey] : [])),
      'listing-videos': async (keys) =>
        (
          await db.listingVideo.findMany({
            where: { uploadKey: { in: keys } },
            select: { uploadKey: true },
          })
        ).flatMap((v) => (v.uploadKey ? [v.uploadKey] : [])),
    };
    return [
      ...STAGING_KINDS.map((kind): UploadRoot => ({
        prefix: stagingRoot(kind, market),
        // İlan fotoğrafı ve videosu kuyrukta işlenene kadar geçici dosyayı gösterir; diğerleri
        // kayıtta eşzamanlı işlenip silinir.
        referenced: queued[kind] ?? none,
      })),
      {
        prefix: `avatars/${m}/`,
        referenced: async (keys) =>
          (
            await db.profile.findMany({
              where: { avatarKey: { in: keys } },
              select: { avatarKey: true },
            })
          ).flatMap((p) => (p.avatarKey ? [p.avatarKey] : [])),
      },
      {
        prefix: `stores/${m}/`,
        referenced: async (keys) =>
          (
            await db.store.findMany({
              where: { OR: [{ logoKey: { in: keys } }, { coverKey: { in: keys } }] },
              select: { logoKey: true, coverKey: true },
            })
          ).flatMap((s) => [s.logoKey, s.coverKey].filter((k): k is string => k !== null)),
      },
      {
        prefix: `kyc/business/${m}/`,
        referenced: async (keys) =>
          (
            await db.businessProfile.findMany({
              where: { documentKeys: { hasSome: keys } },
              select: { documentKeys: true },
            })
          ).flatMap((b) => b.documentKeys),
      },
      {
        prefix: `orders/${m}/`,
        matches: (key) => key.includes('/proofs/'),
        referenced: async (keys) =>
          (
            await db.order.findMany({
              where: { deliveryProofKeys: { hasSome: keys } },
              select: { deliveryProofKeys: true },
            })
          ).flatMap((o) => o.deliveryProofKeys),
      },
    ];
  }
}
