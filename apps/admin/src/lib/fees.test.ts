import { describe, expect, it } from 'vitest';
import { categoryRows, formValue, parseFeeForm, type FeesAdminView } from './fees';

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};

const RULE = {
  sellerCommissionBps: 500,
  sellerCommissionMinMinor: 100,
  sellerCommissionMaxMinor: null,
  buyerServiceFeeBps: 0,
  buyerServiceFeeFixedMinor: 0,
};

describe('komisyon formu', () => {
  it('yüzde ve tutar alt birime; boş alan gönderilmez', () => {
    expect(
      parseFeeForm(
        form({
          'rule.sellerCommissionBps': '5,5',
          'rule.sellerCommissionMinMinor': '15',
          'rule.buyerServiceFeeFixedMinor': ' 2.50 ',
          'rule.buyerServiceFeeBps': '',
        }),
      ),
    ).toEqual({
      ok: true,
      rule: {
        sellerCommissionBps: 550,
        sellerCommissionMinMinor: 1_500,
        buyerServiceFeeFixedMinor: 250,
      },
    });
  });

  it('üst sınır yok işaretliyse null; geçersiz biçim ve %100 üstü hata', () => {
    expect(
      parseFeeForm(form({ 'rule.sellerCommissionMaxMinor': '99', 'rule.noMax': 'on' })),
    ).toEqual({ ok: true, rule: { sellerCommissionMaxMinor: null } });
    expect(
      parseFeeForm(form({ 'rule.sellerCommissionBps': '5,555', 'rule.buyerServiceFeeBps': '101' })),
    ).toEqual({
      ok: false,
      fields: {
        'rule.sellerCommissionBps': 'invalid_format',
        'rule.buyerServiceFeeBps': 'too_big',
      },
    });
    expect(parseFeeForm(form({ 'rule.sellerCommissionMinMinor': '-1' })).ok).toBe(false);
  });

  it('ön değer', () => {
    expect(formValue({ sellerCommissionBps: 550 }, 'sellerCommissionBps')).toBe('5.5');
    expect(formValue({ sellerCommissionMaxMinor: null }, 'sellerCommissionMaxMinor')).toBe('');
    expect(formValue({}, 'buyerServiceFeeBps')).toBe('');
  });

  it('kategori satırları: yapılandırma ve panel birleşik, aracılı ayrı satır', () => {
    const view: FeesAdminView = {
      currency: 'TRY',
      config: {
        fees: RULE,
        categoryFees: { 'digital.gameAccount': { sellerCommissionBps: 600 } },
        mediatedCategoryFees: { 'digital.gameAccount': { sellerCommissionBps: 1_000 } },
      },
      effective: {
        fees: RULE,
        categoryFees: {
          'digital.gameAccount': { sellerCommissionBps: 600 },
          fashion: { sellerCommissionBps: 300 },
        },
        mediatedCategoryFees: { 'digital.gameAccount': { sellerCommissionBps: 1_000 } },
      },
      overrides: [
        {
          categoryKey: 'fashion',
          mediated: false,
          rule: { sellerCommissionBps: 300 },
          updatedAt: '2026-12-10T10:00:00.000Z',
          updatedBy: 'tr_1',
        },
      ],
      history: [],
    };
    expect(
      categoryRows(view).map((r) => [r.categoryKey, r.mediated, r.config !== null, !!r.override]),
    ).toEqual([
      ['digital.gameAccount', false, true, false],
      ['digital.gameAccount', true, true, false],
      ['fashion', false, false, true],
    ]);
  });
});
