import { encodeId } from '@argus/types';
import { describe, expect, it } from 'vitest';
import { memoryRouter } from '../../test/memory-db.js';
import type { AuthUser } from '../auth/auth.types.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import { testEnv } from '../test-env.js';
import { DigitalCodesService } from './digital-codes.service.js';
import { DigitalCrypto } from './digital-crypto.service.js';

const id = (n: number) => `0193a5b2-7c1e-7f00-8a00-${String(n).padStart(12, '0')}`;
const SELLER = id(1);
const OTHER = id(2);
const EPIN = id(10);
const MANUAL = id(11);
const FASHION = id(12);
const auth = (userId: string, market: 'TR' | 'BG' = 'TR'): AuthUser => ({
  userId,
  publicId: encodeId(market, userId),
  market,
  sessionId: id(99),
});

async function setup() {
  const { dbs, router } = memoryRouter();
  const env = testEnv();
  const crypto = new DigitalCrypto(env);
  const service = new DigitalCodesService(
    router as unknown as DatabaseRouter,
    crypto,
    new PiiCrypto(env),
  );
  for (const db of [dbs.TR, dbs.BG]) {
    await db.category.create({ data: { id: id(30), key: 'digital.epin', listingType: 'DIGITAL' } });
    await db.category.create({ data: { id: id(31), key: 'fashion', listingType: 'PHYSICAL' } });
    const listing = (listingId: string, categoryId: string, deliveryType?: string) =>
      db.listing.create({
        data: {
          id: listingId,
          sellerId: SELLER,
          categoryId,
          status: 'ACTIVE',
          title: 'Valorant 1000 VP',
          attributes: deliveryType ? { deliveryType } : {},
          currency: 'TRY',
        },
      });
    await listing(EPIN, id(30), 'instant');
    await listing(MANUAL, id(30), 'manual');
    await listing(FASHION, id(31));
  }
  return { db: dbs.TR, dbs, service, crypto };
}

describe('dijital kod deposu', () => {
  it('yükler: şifreli saklar, tekrarları ve geçersizleri sayar, stok döner', async () => {
    const { db, service, crypto } = await setup();
    const result = await service.upload(
      auth(SELLER),
      EPIN,
      'kod\nAAAA-1111\nBBBB-2222\nAAAA-1111\nx\n',
    );
    expect(result).toEqual({
      lines: 4,
      added: 2,
      duplicates: 1,
      invalid: 1,
      stock: { available: 2, reserved: 0, sold: 0 },
    });
    const rows = await db.digitalCode.findMany({});
    expect(rows.map((r) => r.hint)).toEqual(['1111', '2222']);
    expect(JSON.stringify(rows)).not.toContain('AAAA-1111');
    expect(crypto.decrypt('TR', `code:${EPIN}`, rows[0]!.codeEnc as string)).toBe('AAAA-1111');
    expect(await db.digitalCodeUpload.findFirst({})).toMatchObject({
      lines: 4,
      added: 2,
      duplicates: 1,
      invalid: 1,
    });
  });

  it('aynı kod markette ikinci kez yüklenemez (başka ilana da); diğer market ayrı', async () => {
    const { db, dbs, service } = await setup();
    await service.upload(auth(SELLER), EPIN, 'AAAA-1111');
    await db.listing.create({
      data: {
        id: id(13),
        sellerId: OTHER,
        categoryId: id(30),
        status: 'ACTIVE',
        title: 'x',
        attributes: { deliveryType: 'instant' },
        currency: 'TRY',
      },
    });
    const again = await service.upload(auth(OTHER), id(13), 'AAAA-1111\nCCCC-3333');
    expect(again).toMatchObject({ added: 1, duplicates: 1 });
    expect(await service.upload(auth(SELLER, 'BG'), EPIN, 'AAAA-1111')).toMatchObject({
      added: 1,
    });
    expect(await dbs.BG.digitalCode.count()).toBe(1);
  });

  it('yalnızca sahibin anında teslimli dijital ilanı; kapalı ilana ve sınır üstüne yükleme yok', async () => {
    const { db, service } = await setup();
    await expect(service.upload(auth(OTHER), EPIN, 'AAAA-1111')).rejects.toMatchObject({
      key: 'listing.errors.notFound',
    });
    await expect(service.upload(auth(SELLER), MANUAL, 'AAAA-1111')).rejects.toMatchObject({
      key: 'digital.errors.notInstant',
    });
    await expect(service.upload(auth(SELLER), FASHION, 'AAAA-1111')).rejects.toMatchObject({
      key: 'digital.errors.notInstant',
    });
    await expect(service.upload(auth(SELLER), EPIN, '\n# yok\nx')).rejects.toMatchObject({
      key: 'digital.errors.empty',
    });
    const many = Array.from({ length: 1001 }, (_, i) => `KOD-${i}`).join('\n');
    await expect(service.upload(auth(SELLER), EPIN, many)).rejects.toMatchObject({
      key: 'digital.errors.tooManyLines',
      details: { values: { max: 1000 } },
    });
    await db.listing.update({ where: { id: EPIN }, data: { status: 'SOLD' } });
    await expect(service.upload(auth(SELLER), EPIN, 'AAAA-1111')).rejects.toMatchObject({
      key: 'digital.errors.listingClosed',
    });
  });

  it('liste düz metin içermez; satılmamış kod silinir, satılmış silinemez', async () => {
    const { db, service } = await setup();
    await service.upload(auth(SELLER), EPIN, 'AAAA-1111\nBBBB-2222\nCCCC-3333');
    const [first, second] = await db.digitalCode.findMany({ orderBy: { createdAt: 'asc' } });
    await db.digitalCode.update({
      where: { id: first!.id as string },
      data: { status: 'SOLD', soldAt: new Date() },
    });
    const page = await service.list(auth(SELLER), EPIN, undefined, undefined);
    expect(page.stock).toEqual({ available: 2, reserved: 0, sold: 1 });
    expect(page.items).toHaveLength(3);
    expect(Object.keys(page.items[0]!)).toEqual(['id', 'hint', 'status', 'createdAt', 'soldAt']);
    const sold = await service.list(auth(SELLER), EPIN, 'SOLD', undefined);
    expect(sold.items.map((c) => c.hint)).toEqual(['1111']);

    await expect(service.remove(auth(SELLER), EPIN, first!.id as string)).rejects.toMatchObject({
      key: 'digital.errors.codeNotAvailable',
    });
    await expect(service.remove(auth(OTHER), EPIN, second!.id as string)).rejects.toMatchObject({
      key: 'listing.errors.notFound',
    });
    await expect(service.remove(auth(SELLER), EPIN, id(77))).rejects.toMatchObject({
      key: 'digital.errors.codeNotFound',
    });
    expect(await service.remove(auth(SELLER), EPIN, second!.id as string)).toEqual({
      available: 1,
      reserved: 0,
      sold: 1,
    });
  });
});
