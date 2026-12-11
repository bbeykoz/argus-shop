import { describe, expect, it } from 'vitest';
import { parseExtendDays, storeApiPath, storeFilter, storeQuery } from './stores';

const form = (days: string) => {
  const data = new FormData();
  data.set('days', days);
  return data;
};

describe('mağaza abonelikleri ekranı', () => {
  it('görünüm ve süzgeç adres satırından', () => {
    expect(storeFilter({})).toEqual({ view: 'active' });
    expect(storeFilter({ view: 'ended', status: 'FAILED' })).toEqual({ view: 'ended' });
    expect(storeFilter({ view: 'sales', status: 'FAILED', period: '2027-01' })).toEqual({
      view: 'sales',
      status: 'FAILED',
      period: '2027-01',
    });
    expect(storeFilter({ view: 'sales', status: 'PAID', period: '2027-13' })).toEqual({
      view: 'sales',
    });
    expect(storeFilter({ view: 'nope' })).toEqual({ view: 'active' });
  });

  it('sayfa ve API sorguları', () => {
    expect(storeQuery({ view: 'active' }, 0)).toBe('');
    expect(storeQuery({ view: 'sales', status: 'PENDING', period: '2027-01' }, 2)).toBe(
      '?view=sales&status=PENDING&period=2027-01&page=2',
    );
    expect(storeApiPath({ view: 'active' }, 0)).toBe('/stores/subscriptions');
    expect(storeApiPath({ view: 'ended' }, 1)).toBe('/stores/subscriptions?state=ended&page=1');
    expect(storeApiPath({ view: 'sales', period: '2027-01' }, 0)).toBe(
      '/stores/purchases?period=2027-01',
    );
  });

  it('uzatma gün sayısı', () => {
    expect(parseExtendDays(form('7'))).toEqual({ ok: true, days: 7 });
    expect(parseExtendDays(form(' 365 '))).toEqual({ ok: true, days: 365 });
    for (const bad of ['0', '366', '1.5', '-3', 'abc', '']) {
      expect(parseExtendDays(form(bad))).toEqual({ ok: false });
    }
  });
});
