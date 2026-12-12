import { describe, expect, it } from 'vitest';
import { campaignStatusOf, clickRate, isCampaignOf, parseCampaign, parseCreative } from './ads';

function form(values: Record<string, string | readonly string[]>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) {
    for (const item of typeof value === 'string' ? [value] : value) data.append(name, item);
  }
  return data;
}

const valid = {
  name: 'Kış kampanyası',
  advertiser: 'Örnek Oyun A.Ş.',
  payer: '',
  contractRef: ' RK-1 ',
  startDay: '2027-01-05',
  endDay: '2027-01-31',
  weight: '3',
  impressionCap: '',
  slots: ['HOME_TOP', 'CATEGORY_TOP', 'HOME_TOP', 'NOPE'],
  categoryKeys: 'digital.epin, digital.game\nvehicles  digital.epin',
  locales: ['tr', 'bg'],
};

describe('kampanya formu', () => {
  it('geçerli formu API gövdesine çevirir', () => {
    expect(parseCampaign(form(valid))).toEqual({
      ok: true,
      value: {
        name: 'Kış kampanyası',
        advertiser: 'Örnek Oyun A.Ş.',
        payer: null,
        contractRef: 'RK-1',
        startDay: '2027-01-05',
        endDay: '2027-01-31',
        weight: 3,
        impressionCap: null,
        slots: ['HOME_TOP', 'CATEGORY_TOP'],
        categoryKeys: ['digital.epin', 'digital.game', 'vehicles'],
        locales: ['tr', 'bg'],
      },
    });
    const capped = parseCampaign(form({ ...valid, impressionCap: '50000' }));
    expect(capped.ok && capped.value.impressionCap).toBe(50_000);
  });

  it('alan hataları', () => {
    expect(
      parseCampaign(
        form({
          ...valid,
          name: 'K',
          startDay: '05.01.2027',
          weight: '0',
          impressionCap: '-5',
          slots: [],
        }),
      ),
    ).toEqual({
      ok: false,
      fields: {
        name: 'too_small',
        startDay: 'invalid_type',
        weight: 'invalid_type',
        impressionCap: 'invalid_type',
        slots: 'too_small',
      },
    });
    expect(parseCampaign(form({ ...valid, endDay: '2027-01-04' }))).toEqual({
      ok: false,
      fields: { endDay: 'too_small' },
    });
    expect(parseCampaign(form({ ...valid, weight: '101' }))).toMatchObject({
      fields: { weight: 'invalid_type' },
    });
    expect(parseCampaign(form({ ...valid, categoryKeys: 'x'.repeat(101) }))).toMatchObject({
      fields: { categoryKeys: 'invalid_type' },
    });
  });
});

describe('görsel formu', () => {
  it('biçim, dil, açıklama ve https hedef', () => {
    expect(
      parseCreative(
        form({ format: 'BILLBOARD', locale: '', alt: 'Kış', targetUrl: 'https://a.example/x' }),
      ),
    ).toEqual({
      ok: true,
      value: { format: 'BILLBOARD', locale: null, alt: 'Kış', targetUrl: 'https://a.example/x' },
    });
    expect(
      parseCreative(form({ format: 'GIANT', alt: 'K', targetUrl: 'http://a.example/x' })),
    ).toEqual({
      ok: false,
      fields: { format: 'invalid_type', alt: 'too_small', targetUrl: 'invalid_type' },
    });
  });
});

describe('yardımcılar', () => {
  it('durum, kimlik ve tıklama oranı', () => {
    expect(campaignStatusOf('PAUSED')).toBe('PAUSED');
    expect(campaignStatusOf('x')).toBeNull();
    const id = 'tr_0b0f5d4e-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
    expect(isCampaignOf(id, 'TR')).toBe(true);
    expect(isCampaignOf(id, 'BG')).toBe(false);
    expect(clickRate(0, 0)).toBeNull();
    expect(clickRate(3, 1)).toBe(33.33);
  });
});
