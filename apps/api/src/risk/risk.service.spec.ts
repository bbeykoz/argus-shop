import { describe, expect, it, vi } from 'vitest';
import { memoryRouter } from '../../test/memory-db.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import { testEnv } from '../test-env.js';
import { DevIpReputationProvider, IpReputationProvider } from './ip-reputation.provider.js';
import { RiskService } from './risk.service.js';

const id = (n: number) => `0193a5b2-7c1e-7f00-8a00-${String(n).padStart(12, '0')}`;
const BUYER = id(1);
const SELLER = id(2);
const LISTING = id(10);
const NOW = new Date('2026-12-10T12:00:00Z');
const DAY = 86_400_000;
const PUBLIC_IP = '198.51.100.20';

async function setup(provider: IpReputationProvider = new DevIpReputationProvider()) {
  const { dbs, router } = memoryRouter();
  const pii = new PiiCrypto(testEnv());
  const risk = new RiskService(router as unknown as DatabaseRouter, pii, provider);
  const db = dbs.TR;
  const old = new Date(NOW.getTime() - 400 * DAY);
  for (const [userId, createdAt] of [
    [BUYER, old],
    [SELLER, old],
  ] as const) {
    await db.user.create({ data: { id: userId, emailHash: userId, createdAt } as never });
  }
  await db.listing.create({
    data: { id: LISTING, sellerId: SELLER, priceMinor: 100_000n, status: 'ACTIVE' } as never,
  });
  const session = (userId: string, ip: string | null, device: string | null, at = NOW) =>
    db.session.create({
      data: {
        userId,
        ipHash: ip ? pii.hash('TR', 'ip', ip) : null,
        deviceHash: device ? pii.hash('TR', 'device', device) : null,
        lastUsedAt: at,
        expiresAt: new Date(NOW.getTime() + DAY),
      } as never,
    });
  const order = (meta: { ip: string; deviceId?: string }, amountMinor = 100_000n) =>
    risk.assessOrder(
      'TR',
      { buyerId: BUYER, sellerId: SELLER, listingId: LISTING, amountMinor },
      { userAgent: undefined, ...meta },
      NOW,
    );
  return { db, pii, risk, session, order };
}

describe('RiskService.assessOrder', () => {
  it('eski hesaplar, temiz geçmiş: skor 0', async () => {
    const t = await setup();
    expect(await t.order({ ip: PUBLIC_IP, deviceId: 'device-aaaaaaaaaaaa' })).toEqual({
      score: 0,
      signals: [],
      review: false,
    });
  });

  it('satıcıyla aynı cihaz, VPN, kopya fotoğraf, fiyat düşüşü ve ihlaller', async () => {
    const t = await setup();
    await t.session(SELLER, '192.0.2.1', 'device-shared-000001');
    // Geriye bakma süresinden eski oturum sayılmaz.
    await t.session(id(3), '203.0.113.9', null, new Date(NOW.getTime() - 40 * DAY));
    await t.db.listingFlag.create({
      data: { listingId: LISTING, source: 'DUPLICATE_PHOTO', code: 'DUPLICATE', resolution: null },
    });
    await t.db.listingPriceChange.create({
      data: {
        listingId: LISTING,
        oldPriceMinor: 200_000n,
        newPriceMinor: 100_000n,
        createdAt: new Date(NOW.getTime() - 3_600_000),
      },
    });
    await t.db.messagingStrike.create({
      data: { userId: SELLER, kinds: ['iban'], createdAt: NOW } as never,
    });
    const result = await t.order({ ip: '203.0.113.9', deviceId: 'device-shared-000001' });
    expect(result.signals.map((s) => s.code)).toEqual([
      'ANONYMOUS_IP',
      'SAME_PARTY',
      'PRICE_DROP',
      'DUPLICATE_PHOTO',
      'OFF_PLATFORM',
    ]);
    expect(result.signals.find((s) => s.code === 'PRICE_DROP')?.value).toBe(50);
    expect(result).toMatchObject({ score: 100, review: true });
  });

  it('moderatörün onayladığı kopya fotoğraf sayılmaz; yerel ağ IP sinyali vermez', async () => {
    const t = await setup();
    await t.db.listingFlag.create({
      data: {
        listingId: LISTING,
        source: 'DUPLICATE_PHOTO',
        code: 'DUPLICATE',
        resolution: 'APPROVED',
      },
    });
    await t.session(SELLER, '10.0.0.5', null);
    for (const other of [id(3), id(4), id(5)]) await t.session(other, '10.0.0.5', null);
    const result = await t.order({ ip: '10.0.0.5' });
    expect(result.score).toBe(0);
  });

  it('paylaşılan IP ve cihaz: başka hesaplar ayrı sayılır', async () => {
    const t = await setup();
    for (const other of [id(3), id(4), id(5)]) {
      await t.session(other, PUBLIC_IP, 'device-farm-0000001');
      await t.session(other, PUBLIC_IP, 'device-farm-0000001');
    }
    await t.session(BUYER, PUBLIC_IP, 'device-farm-0000001');
    const result = await t.order({ ip: PUBLIC_IP, deviceId: 'device-farm-0000001' });
    expect(result.signals).toEqual([
      { code: 'SHARED_IP', weight: 15, value: 3 },
      { code: 'SHARED_DEVICE', weight: 25, value: 3 },
    ]);
  });

  it('yeni hesap + yüksek tutar ve hızlı ardışık sipariş', async () => {
    const t = await setup();
    await t.db.user.update({ where: { id: BUYER }, data: { createdAt: NOW } });
    for (let i = 0; i < 4; i += 1) {
      await t.db.order.create({ data: { buyerId: BUYER, createdAt: NOW } as never });
    }
    const result = await t.order({ ip: PUBLIC_IP }, 1_000_000n);
    expect(result.signals.map((s) => s.code)).toEqual(['NEW_BUYER_HIGH_AMOUNT', 'ORDER_VELOCITY']);
    expect(result.signals[1]).toMatchObject({ value: 5 });
  });

  it('IP itibarı sorgusu hata verirse sinyal yok sayılır', async () => {
    const failing = { anonymous: vi.fn(async () => Promise.reject(new Error('timeout'))) };
    const t = await setup(failing as unknown as IpReputationProvider);
    expect((await t.order({ ip: '203.0.113.1' })).score).toBe(0);
    expect(failing.anonymous).toHaveBeenCalledWith('203.0.113.1');
  });
});

describe('RiskService.assessListing ve kayıt', () => {
  it('yayın hızı: son pencerede yayına gönderilen başka ilanlar', async () => {
    const t = await setup();
    for (let i = 0; i < 9; i += 1) {
      await t.db.listingEvent.create({
        data: {
          listingId: id(100 + i),
          fromStatus: 'DRAFT',
          toStatus: 'ACTIVE',
          actorId: SELLER,
          createdAt: NOW,
        } as never,
      });
    }
    const result = await t.risk.assessListing(
      'TR',
      { id: LISTING, sellerId: SELLER, priceMinor: null },
      { ip: '203.0.113.4', userAgent: undefined },
      NOW,
    );
    expect(result.signals).toEqual([
      { code: 'ANONYMOUS_IP', weight: 20 },
      { code: 'LISTING_VELOCITY', weight: 20, value: 10 },
    ]);
    await t.risk.record(t.db as never, { listingId: LISTING }, SELLER, result);
    const [row] = t.db.riskAssessment.rows;
    expect(row).toMatchObject({ subject: 'LISTING', listingId: LISTING, score: 40, review: false });
  });
});
