import { createTranslator } from '@argus/i18n';
import { describe, expect, it, vi } from 'vitest';
import {
  aggregateDac7,
  dac7Orders,
  dac7Report,
  formatAddress,
  isReportable,
  needsTaxInfo,
  taxInfoState,
} from './dac7.js';

const S1 = '0193a5b2-7c1e-7f00-8a00-000000000011';
const S2 = '0193a5b2-7c1e-7f00-8a00-000000000012';
const T = {
  reportableMinActivities: 30,
  reportableMaxConsiderationMinor: 200_000,
  collectFromActivities: 25,
  collectFromConsiderationMinor: 150_000,
};
const pii = { decrypt: (_m: string, v: string) => v.replace(/^enc:/, '') };

describe('DAC7 hesapları', () => {
  it('sipariş katkısı: iade bedelden düşer, alıcı hizmet bedeli komisyondan çıkar', async () => {
    const db = {
      $queryRaw: vi.fn(async () => [
        {
          sellerId: S1,
          month: '02',
          itemMinor: 10_000n,
          sellerCommissionMinor: 500n,
          buyerServiceFeeMinor: 200n,
          commission: 700n,
          refunded: 0n,
        },
        {
          sellerId: S1,
          month: '11',
          itemMinor: 10_000n,
          sellerCommissionMinor: 500n,
          buyerServiceFeeMinor: 0n,
          commission: 250n,
          refunded: 5_000n,
        },
        {
          sellerId: S2,
          month: '07',
          itemMinor: 1_000n,
          sellerCommissionMinor: 50n,
          buyerServiceFeeMinor: 0n,
          commission: 50n,
          refunded: 3_000n,
        },
      ]),
    };
    const orders = await dac7Orders(db as never, new Date(0), new Date(1), 'Europe/Sofia', S1);
    expect(orders).toEqual([
      { sellerId: S1, quarter: 1, consideration: 10_000n, fees: 500n },
      { sellerId: S1, quarter: 4, consideration: 5_000n, fees: 250n },
      { sellerId: S2, quarter: 3, consideration: 0n, fees: 50n },
    ]);
    const [first] = aggregateDac7(orders);
    expect(first).toMatchObject({
      sellerId: S1,
      consideration: 15_000n,
      fees: 750n,
      activities: 2,
    });
    expect(first!.quarters[3]).toEqual({ consideration: 5_000n, fees: 250n, activities: 1 });
  });

  it('eşikler: raporlama ve vergi bilgisi toplama', () => {
    expect(isReportable({ activities: 29, consideration: 200_000n }, T)).toBe(false);
    expect(isReportable({ activities: 30, consideration: 0n }, T)).toBe(true);
    expect(isReportable({ activities: 1, consideration: 200_001n }, T)).toBe(true);
    expect(needsTaxInfo({ activities: 24, consideration: 149_999n }, T)).toBe(false);
    expect(needsTaxInfo({ activities: 25, consideration: 0n }, T)).toBe(true);
    expect(needsTaxInfo({ activities: 0, consideration: 150_000n }, T)).toBe(true);
    expect(formatAddress(null)).toBeNull();
    expect(
      formatAddress({ line: 'ул. Витоша 1', city: 'София', postalCode: '1000', country: 'BG' }),
    ).toBe('ул. Витоша 1, 1000 София, BG');
  });

  it('dosya: raporlananlar üstte, kimlik bilgileri ve eksik alanlar', async () => {
    const rows = [
      ...Array.from({ length: 30 }, () => ({
        sellerId: S2,
        month: '03',
        itemMinor: 1_000n,
        sellerCommissionMinor: 50n,
        buyerServiceFeeMinor: 0n,
        commission: 50n,
        refunded: 0n,
      })),
      {
        sellerId: S1,
        month: '05',
        itemMinor: 5_000n,
        sellerCommissionMinor: 250n,
        buyerServiceFeeMinor: 0n,
        commission: 250n,
        refunded: 0n,
      },
    ];
    const db = {
      $queryRaw: vi.fn(async () => rows),
      user: {
        findMany: vi.fn(async () => [
          {
            id: S1,
            type: 'INDIVIDUAL',
            legalNameEnc: 'enc:Иван Петров',
            nationalIdEnc: 'enc:7501020018',
            business: null,
            taxInfo: null,
            bankAccounts: [],
          },
          {
            id: S2,
            type: 'BUSINESS',
            legalNameEnc: null,
            nationalIdEnc: null,
            business: {
              status: 'APPROVED',
              legalName: 'Пример ЕООД',
              taxIdEnc: 'enc:121212121',
              vatNumber: 'BG121212121',
              addressLine: 'ул. Раковски 5',
              city: 'София',
              postalCode: '1000',
            },
            taxInfo: null,
            bankAccounts: [
              { ibanEnc: 'enc:BG80BNBG96611020345678', holderNameEnc: 'enc:Пример ЕООД' },
            ],
          },
        ]),
      },
    };
    const output = await dac7Report(
      {
        db: db as never,
        market: 'BG',
        locale: 'bg',
        t: createTranslator('bg'),
        fromDay: '2026-01-01',
        toDay: '2026-12-31',
        timeZone: 'Europe/Sofia',
      },
      pii as never,
    );
    const sheet = output.sheets[0]!;
    expect(sheet.columns).toHaveLength(10 + 12 + 5);
    expect(sheet.rows[0]!.slice(0, 10)).toEqual([
      `bg_${S2}`,
      'Юридическо лице',
      'Пример ЕООД',
      '121212121',
      'BG',
      'BG121212121',
      null,
      'ул. Раковски 5, 1000 София, BG',
      'BG80BNBG96611020345678',
      'Пример ЕООД',
    ]);
    expect(sheet.rows[0]!.slice(10, 13)).toEqual([30_000, 1_500, 30]);
    expect(sheet.rows[0]!.slice(-2)).toEqual(['Да', null]);
    expect(sheet.rows[1]!.slice(-2)).toEqual(['Не', 'Дата на раждане, Адрес, IBAN']);
    await expect(
      dac7Report(
        {
          db: db as never,
          market: 'TR',
          locale: 'tr',
          t: createTranslator('tr'),
          fromDay: '2026-01-01',
          toDay: '2026-12-31',
          timeZone: 'Europe/Istanbul',
        },
        pii as never,
      ),
    ).rejects.toThrow(RangeError);
  });

  it('vergi bilgisi durumu: yalnızca AB marketinin bireysel satıcısı', async () => {
    const user = vi.fn();
    const db = {
      user: { findUnique: user },
      $queryRaw: vi.fn(async () =>
        Array.from({ length: 25 }, () => ({
          sellerId: S1,
          month: '01',
          itemMinor: 100n,
          sellerCommissionMinor: 5n,
          buyerServiceFeeMinor: 0n,
          commission: 5n,
          refunded: 0n,
        })),
      ),
    };
    expect(await taxInfoState(db as never, 'TR', S1)).toEqual({
      applies: false,
      required: false,
      completed: false,
    });
    expect(user).not.toHaveBeenCalled();
    user.mockResolvedValueOnce({
      type: 'BUSINESS',
      business: { status: 'APPROVED' },
      taxInfo: null,
    });
    expect((await taxInfoState(db as never, 'BG', S1)).applies).toBe(false);
    user.mockResolvedValueOnce({ type: 'INDIVIDUAL', business: null, taxInfo: null });
    expect(await taxInfoState(db as never, 'BG', S1)).toEqual({
      applies: true,
      required: true,
      completed: false,
    });
    db.$queryRaw.mockResolvedValueOnce([]);
    user.mockResolvedValueOnce({ type: 'INDIVIDUAL', business: null, taxInfo: { userId: S1 } });
    expect(await taxInfoState(db as never, 'BG', S1)).toEqual({
      applies: true,
      required: false,
      completed: true,
    });
  });
});
