import { getMarketConfig } from '@argus/config';
import { describe, expect, it, vi } from 'vitest';
import type { Env } from '../config/env.js';
import { evidenceUploadPrefix } from '../disputes/dispute-evidence.js';
import { suggestionPrefix } from '../listing-suggestions/listing-suggestions.service.js';
import { videoUploadPrefix } from '../listing-videos/listing-video.js';
import { uploadPrefix } from '../listings/listing-photos.js';
import { messageUploadPrefix } from '../messaging/message-photos.service.js';
import { supportUploadPrefix } from '../support/support-rules.js';
import { MaintenanceQueue } from './maintenance.queue.js';
import {
  MaintenanceService,
  STAGING_KINDS,
  stagingRoot,
  UPLOAD_GRACE_MS,
} from './maintenance.service.js';

const NOW = new Date('2026-12-23T12:00:00Z');
const OLD = new Date(NOW.getTime() - UPLOAD_GRACE_MS - 1);
const FRESH = new Date(NOW.getTime() - 60_000);
const ID = '0193a000-0000-7000-8000-000000000001';

function fakeDb() {
  return {
    promotionPurchase: { updateMany: vi.fn(async () => ({ count: 2 })) },
    storePurchase: { updateMany: vi.fn(async () => ({ count: 1 })) },
    paymentWebhookEvent: { deleteMany: vi.fn(async () => ({ count: 5 })) },
    shippingWebhookEvent: { deleteMany: vi.fn(async () => ({ count: 3 })) },
    choiceBoard: { deleteMany: vi.fn(async () => ({ count: 6 })) },
    listingPhoto: { findMany: vi.fn(async () => [] as { uploadKey: string | null }[]) },
    listingVideo: { findMany: vi.fn(async () => [] as { uploadKey: string | null }[]) },
    profile: { findMany: vi.fn(async () => [] as { avatarKey: string | null }[]) },
    store: {
      findMany: vi.fn(async () => [] as { logoKey: string | null; coverKey: string | null }[]),
    },
    businessProfile: { findMany: vi.fn(async () => [] as { documentKeys: string[] }[]) },
    order: { findMany: vi.fn(async () => [] as { deliveryProofKeys: string[] }[]) },
  };
}

type Listed = { key: string; lastModified: Date };

function setup(objects: Record<string, Listed[]> = {}) {
  const db = fakeDb();
  const storage = {
    list: vi.fn(async function* (prefix: string) {
      const page = objects[prefix];
      if (page) yield page;
    }),
    delete: vi.fn(async (_key: string) => undefined),
  };
  const rekey = { rekey: vi.fn(async () => ({ rekeyed: 4, failed: 0 })) };
  const service = new MaintenanceService(
    { db: () => db } as never,
    storage as never,
    rekey as never,
    { sweep: vi.fn(async () => ({ invitesRewarded: 1, invitesRejected: 0 })) } as never,
    { end: vi.fn(async () => 2) } as never,
  );
  return { service, db, storage };
}

describe('MaintenanceService.sweep', () => {
  it('ödeme süresi dolan kartlı alımları düşürür, saklama süresi dolan bildirimleri siler', async () => {
    const { service, db } = setup();
    await expect(service.sweep('TR', NOW)).resolves.toEqual({
      promotionPurchasesExpired: 2,
      storePurchasesExpired: 1,
      paymentWebhooksPruned: 5,
      shippingWebhooksPruned: 3,
      digitalRekeyed: 4,
      digitalRekeyFailed: 0,
      holidaysEnded: 2,
      boardsPruned: 6,
      invitesRewarded: 1,
      invitesRejected: 0,
    });
    expect(db.choiceBoard.deleteMany).toHaveBeenCalledWith({
      where: { expiresAt: { lte: NOW } },
    });
    const config = getMarketConfig('TR');
    const unpaid = {
      status: 'PENDING',
      method: 'CARD',
      createdAt: { lt: new Date(NOW.getTime() - config.payments.timers.paymentMinutes * 60_000) },
    };
    expect(db.promotionPurchase.updateMany).toHaveBeenCalledWith({
      where: unpaid,
      data: { status: 'FAILED' },
    });
    expect(db.storePurchase.updateMany).toHaveBeenCalledWith({
      where: unpaid,
      data: { status: 'FAILED' },
    });
    // Yalnızca işlenmiş bildirim (processedAt dolu) silinir; hatalı olan kalır.
    expect(db.paymentWebhookEvent.deleteMany).toHaveBeenCalledWith({
      where: {
        processedAt: {
          lt: new Date(NOW.getTime() - config.payments.webhookRetentionDays * 86_400_000),
        },
      },
    });
    expect(db.shippingWebhookEvent.deleteMany).toHaveBeenCalledWith({
      where: {
        processedAt: {
          lt: new Date(NOW.getTime() - config.shipping.webhookRetentionDays * 86_400_000),
        },
      },
    });
  });
});

describe('MaintenanceService.sweepUploads', () => {
  it('eski ve kayda bağlı olmayan geçici dosyayı siler; yeni olana dokunmaz', async () => {
    const root = stagingRoot('messages', 'TR');
    const { service, storage } = setup({
      [root]: [
        { key: `${root}${ID}/old`, lastModified: OLD },
        { key: `${root}${ID}/fresh`, lastModified: FRESH },
      ],
    });
    await expect(service.sweepUploads('TR', NOW)).resolves.toEqual({ scanned: 2, deleted: 1 });
    expect(storage.delete).toHaveBeenCalledExactlyOnceWith(`${root}${ID}/old`);
  });

  it('işlenmeyi bekleyen ilan fotoğrafını korur', async () => {
    const root = stagingRoot('listings', 'BG');
    const waiting = `${root}${ID}/a`;
    const orphan = `${root}${ID}/b`;
    const { service, db, storage } = setup({
      [root]: [
        { key: waiting, lastModified: OLD },
        { key: orphan, lastModified: OLD },
      ],
    });
    db.listingPhoto.findMany.mockResolvedValueOnce([{ uploadKey: waiting }]);
    await service.sweepUploads('BG', NOW);
    expect(db.listingPhoto.findMany).toHaveBeenCalledWith({
      where: { uploadKey: { in: [waiting, orphan] } },
      select: { uploadKey: true },
    });
    expect(storage.delete).toHaveBeenCalledExactlyOnceWith(orphan);
  });

  it('işlenmeyi bekleyen ilan videosunu korur', async () => {
    const root = stagingRoot('listing-videos', 'TR');
    const [waiting, orphan] = [`${root}${ID}/a`, `${root}${ID}/b`];
    const { service, db, storage } = setup({
      [root]: [
        { key: waiting, lastModified: OLD },
        { key: orphan, lastModified: OLD },
      ],
    });
    db.listingVideo.findMany.mockResolvedValueOnce([{ uploadKey: waiting }, { uploadKey: null }]);
    await service.sweepUploads('TR', NOW);
    expect(storage.delete).toHaveBeenCalledExactlyOnceWith(orphan);
  });

  it('kalıcı yere yüklenen dosyayı yalnızca kayıtta yoksa siler', async () => {
    const avatar = `avatars/tr/${ID}/a.webp`;
    const lostAvatar = `avatars/tr/${ID}/b.webp`;
    const logo = `stores/tr/${ID}/logo-1.webp`;
    const cover = `stores/tr/${ID}/cover-2.webp`;
    const doc = `kyc/business/tr/${ID}/1.pdf`;
    const lostDoc = `kyc/business/tr/${ID}/2.pdf`;
    const proof = `orders/tr/${ID}/proofs/1`;
    const lostProof = `orders/tr/${ID}/proofs/2`;
    const invoice = `orders/tr/${ID}/invoice.pdf`;
    const { service, db, storage } = setup({
      'avatars/tr/': [
        { key: avatar, lastModified: OLD },
        { key: lostAvatar, lastModified: OLD },
      ],
      'stores/tr/': [
        { key: logo, lastModified: OLD },
        { key: cover, lastModified: OLD },
      ],
      'kyc/business/tr/': [
        { key: doc, lastModified: OLD },
        { key: lostDoc, lastModified: OLD },
      ],
      'orders/tr/': [
        { key: proof, lastModified: OLD },
        { key: lostProof, lastModified: OLD },
        { key: invoice, lastModified: OLD },
      ],
    });
    db.profile.findMany.mockResolvedValueOnce([{ avatarKey: avatar }]);
    db.store.findMany.mockResolvedValueOnce([{ logoKey: logo, coverKey: cover }]);
    db.businessProfile.findMany.mockResolvedValueOnce([{ documentKeys: [doc] }]);
    db.order.findMany.mockResolvedValueOnce([{ deliveryProofKeys: [proof] }]);

    await expect(service.sweepUploads('TR', NOW)).resolves.toEqual({ scanned: 9, deleted: 3 });
    expect(storage.delete.mock.calls.map(([key]) => key)).toEqual([lostAvatar, lostDoc, lostProof]);
    expect(db.order.findMany).toHaveBeenCalledWith({
      where: { deliveryProofKeys: { hasSome: [proof, lostProof] } },
      select: { deliveryProofKeys: true },
    });
  });

  it('veritabanı okunamazsa hiçbir dosya silinmez', async () => {
    const { service, db, storage } = setup({
      'avatars/bg/': [{ key: `avatars/bg/${ID}/a.webp`, lastModified: OLD }],
    });
    db.profile.findMany.mockRejectedValueOnce(new Error('db down'));
    await expect(service.sweepUploads('BG', NOW)).rejects.toThrow('db down');
    expect(storage.delete).not.toHaveBeenCalled();
  });

  it('geçici yükleme önekleri taranan kökler altında', () => {
    const roots = STAGING_KINDS.map((kind) => stagingRoot(kind, 'TR'));
    const prefixes = [
      uploadPrefix('TR', ID),
      videoUploadPrefix('TR', ID),
      evidenceUploadPrefix('TR', ID),
      suggestionPrefix({ market: 'TR', userId: ID }),
      supportUploadPrefix('TR', ID),
      messageUploadPrefix('TR', ID),
      `uploads/ads/tr/${ID}/`,
    ];
    for (const prefix of prefixes) {
      expect(roots.some((root) => prefix.startsWith(root))).toBe(true);
    }
  });
});

describe('MaintenanceQueue', () => {
  const maintenance = {
    sweep: vi.fn(async () => ({ promotionPurchasesExpired: 0 })),
    sweepUploads: vi.fn(async () => ({ scanned: 4, deleted: 1 })),
  };
  const queue = new MaintenanceQueue({ JOBS_WORKER_ENABLED: false } as Env, maintenance as never);

  it('işi markete yönlendirir', async () => {
    await queue.handle({ name: 'sweep', data: { market: 'TR' } });
    expect(maintenance.sweep).toHaveBeenCalledWith('TR');
    await expect(queue.handle({ name: 'uploads', data: { market: 'BG' } })).resolves.toEqual({
      scanned: 4,
      deleted: 1,
    });
    expect(maintenance.sweepUploads).toHaveBeenCalledWith('BG');
  });

  it('bilinmeyen iş veya market reddedilir', async () => {
    await expect(queue.handle({ name: 'other', data: { market: 'TR' } })).rejects.toThrow();
    await expect(queue.handle({ name: 'sweep', data: { market: 'XX' } })).rejects.toThrow();
  });

  it('worker kapalıyken planlama yapılmaz', async () => {
    await expect(queue.onApplicationBootstrap()).resolves.toBeUndefined();
    await queue.onModuleDestroy();
  });
});
