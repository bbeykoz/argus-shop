import { describe, expect, it, vi } from 'vitest';
import { rejection } from '../../test/kyc-helpers.js';
import type { AuthUser } from '../auth/auth.types.js';
import { TaxInfoService, taxInfoSchema } from './tax-info.service.js';

const U = '0193a5b2-7c1e-7f00-8a00-000000000001';
const NOW = new Date('2026-12-11T10:00:00Z');
const META = { ip: '127.0.0.1', userAgent: 'vitest' };
const bg = { userId: U, market: 'BG' } as AuthUser;
const ADDRESS = { line: 'ул. Витоша 1', city: 'София', postalCode: '1000', country: 'BG' as const };
// 7501020018: 02.01.1975 doğumlu geçerli ЕГН
const sale = {
  sellerId: U,
  month: '03',
  itemMinor: 10_000n,
  sellerCommissionMinor: 500n,
  buyerServiceFeeMinor: 0n,
  commission: 500n,
  refunded: 0n,
};

function setup(options: { nationalId?: string | null; taxInfo?: boolean; sales?: number } = {}) {
  const pii = {
    encrypt: (_m: string, v: string) => `enc:${v}`,
    decrypt: (_m: string, v: string) => v.replace(/^enc:/, ''),
  };
  const nationalIdEnc =
    options.nationalId === null ? null : `enc:${options.nationalId ?? '7501020018'}`;
  const taxInfo = options.taxInfo
    ? { userId: U, birthDateEnc: 'enc:1975-01-02', addressEnc: `enc:${JSON.stringify(ADDRESS)}` }
    : null;
  const db = {
    user: {
      findUnique: vi.fn(async (..._args: unknown[]) => ({
        type: 'INDIVIDUAL',
        business: null,
        taxInfo,
      })),
      findUniqueOrThrow: vi.fn(async (..._args: unknown[]) => ({ nationalIdEnc, taxInfo })),
    },
    $queryRaw: vi.fn(async (..._args: unknown[]) =>
      Array.from({ length: options.sales ?? 25 }, () => sale),
    ),
    sellerTaxInfo: { upsert: vi.fn(async (..._args: unknown[]) => undefined) },
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(db)),
  };
  const audit = { record: vi.fn(async (..._args: unknown[]) => undefined) };
  return {
    service: new TaxInfoService({ db: () => db } as never, pii as never, audit as never),
    db,
    audit,
  };
}

describe('DAC7 vergi bilgileri', () => {
  it('durum: eşik geçildi, doğum tarihi ЕГН’den', async () => {
    const { service } = setup();
    expect(await service.get(bg, NOW)).toEqual({
      applies: true,
      required: true,
      completed: false,
      needsBirthDate: false,
      birthDate: '1975-01-02',
      address: null,
    });
    const saved = setup({ taxInfo: true, sales: 0 });
    expect(await saved.service.get(bg, NOW)).toMatchObject({
      required: false,
      completed: true,
      address: ADDRESS,
    });
    const tr = setup();
    expect(await tr.service.get({ userId: U, market: 'TR' } as AuthUser, NOW)).toMatchObject({
      applies: false,
      address: null,
    });
  });

  it('kayıt: şifreli adres, doğum tarihi ЕГН’den, denetim', async () => {
    const { service, db, audit } = setup();
    await service.save(bg, { ...ADDRESS, birthDate: '2000-01-01' }, META, NOW);
    expect(db.sellerTaxInfo.upsert).toHaveBeenCalledWith({
      where: { userId: U },
      create: {
        userId: U,
        birthDateEnc: 'enc:1975-01-02',
        addressEnc: `enc:${JSON.stringify(ADDRESS)}`,
      },
      update: { birthDateEnc: 'enc:1975-01-02', addressEnc: `enc:${JSON.stringify(ADDRESS)}` },
    });
    expect(audit.record.mock.calls[0]![2]).toMatchObject({
      action: 'kyc.tax_info_saved',
      metadata: { country: 'BG' },
    });
  });

  it('hatalar: kapsam dışı, kimliksiz, doğum tarihi eksik veya geçersiz', async () => {
    const tr = setup();
    expect(
      (
        await rejection(
          tr.service.save({ userId: U, market: 'TR' } as AuthUser, ADDRESS, META, NOW),
        )
      ).key,
    ).toBe('kyc.errors.taxInfoNotApplicable');
    const noId = setup({ nationalId: null });
    expect((await rejection(noId.service.save(bg, ADDRESS, META, NOW))).key).toBe(
      'kyc.errors.identityRequired',
    );
    const badEgn = setup({ nationalId: '1234567890' });
    expect((await rejection(badEgn.service.save(bg, ADDRESS, META, NOW))).key).toBe(
      'kyc.errors.birthDateRequired',
    );
    for (const birthDate of ['2015-01-01', '1890-01-01', '2026-02-30x']) {
      const error = await rejection(badEgn.service.save(bg, { ...ADDRESS, birthDate }, META, NOW));
      expect(error.key).toBe('kyc.errors.invalidBirthDate');
    }
    await badEgn.service.save(bg, { ...ADDRESS, birthDate: '1990-05-06' }, META, NOW);
    expect(badEgn.db.sellerTaxInfo.upsert.mock.calls[0]![0]).toMatchObject({
      create: { birthDateEnc: 'enc:1990-05-06' },
    });
  });

  it('şema: AB ülkesi, posta kodu ve HTML yok', () => {
    expect(taxInfoSchema.safeParse(ADDRESS).success).toBe(true);
    expect(taxInfoSchema.safeParse({ ...ADDRESS, country: 'TR' }).success).toBe(false);
    expect(taxInfoSchema.safeParse({ ...ADDRESS, postalCode: '1' }).success).toBe(false);
    expect(taxInfoSchema.safeParse({ ...ADDRESS, line: '<script>' }).success).toBe(false);
  });
});
