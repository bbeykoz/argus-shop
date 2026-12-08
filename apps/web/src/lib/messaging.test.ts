import { describe, expect, it } from 'vitest';
import {
  counterpartName,
  lastReadMine,
  linkSegments,
  mergeMessages,
  withLatestOffers,
  type MessageView,
  type OfferView,
} from './messaging';

const offer = (status: OfferView['status']): OfferView => ({
  id: 'tr_o1',
  side: 'BUYER',
  fromMe: true,
  amount: { amountMinor: 100_000, currency: 'TRY' },
  status,
  expiresAt: '2026-12-11T10:00:00.000Z',
  canRespond: false,
});

const message = (id: string, at: string, extra: Partial<MessageView> = {}): MessageView => ({
  id,
  kind: 'TEXT',
  side: 'BUYER',
  fromMe: true,
  body: id,
  offer: null,
  systemCode: null,
  warnings: [],
  photo: null,
  redacted: false,
  createdAt: at,
  ...extra,
});

describe('mergeMessages', () => {
  it('kimliğe göre tekil, eskiden yeniye; son gelen kazanır', () => {
    const a = message('a', '2026-12-09T10:00:00.000Z');
    const b = message('b', '2026-12-09T10:01:00.000Z');
    const bUpdated = { ...b, body: 'güncel' };
    expect(mergeMessages([b], [a, bUpdated]).map((m) => [m.id, m.body])).toEqual([
      ['a', 'a'],
      ['b', 'güncel'],
    ]);
  });
});

describe('withLatestOffers', () => {
  it('teklifin son durumu eski karta da yansır', () => {
    const list = withLatestOffers([
      message('m1', '2026-12-09T10:00:00.000Z', { kind: 'OFFER', offer: offer('PENDING') }),
      message('m2', '2026-12-09T10:01:00.000Z', { kind: 'SYSTEM', offer: offer('ACCEPTED') }),
    ]);
    expect(list.map((m) => m.offer?.status)).toEqual(['ACCEPTED', 'ACCEPTED']);
  });
});

describe('lastReadMine', () => {
  it('karşı tarafın okuduğu son iletim', () => {
    const list = [
      message('a', '2026-12-09T10:00:00.000Z'),
      message('b', '2026-12-09T10:01:00.000Z', { fromMe: false }),
      message('c', '2026-12-09T10:02:00.000Z'),
      message('d', '2026-12-09T10:05:00.000Z'),
    ];
    expect(lastReadMine(list, '2026-12-09T10:03:00.000Z')).toBe('c');
    expect(lastReadMine(list, null)).toBeNull();
  });
});

describe('linkSegments', () => {
  const hosts = ['argus.com.tr', 'argus.bg'];

  it('dış bağlantı uyarı sayfasından, platform bağlantısı doğrudan', () => {
    expect(
      linkSegments('Bak: https://argus.com.tr/tr/ilan/x, sonra pay-argus.com/abc.', 'tr', hosts),
    ).toEqual([
      { type: 'text', text: 'Bak: ' },
      {
        type: 'link',
        text: 'https://argus.com.tr/tr/ilan/x',
        href: 'https://argus.com.tr/tr/ilan/x',
        external: false,
      },
      { type: 'text', text: ', sonra ' },
      {
        type: 'link',
        text: 'pay-argus.com/abc',
        href: '/tr/dis-baglanti?url=https%3A%2F%2Fpay-argus.com%2Fabc',
        external: true,
      },
      { type: 'text', text: '.' },
    ]);
  });

  it('bağlantısız metin tek parça; bozuk bağlantı düz metin', () => {
    expect(linkSegments('1.250 TL son fiyat', 'tr', hosts)).toEqual([
      { type: 'text', text: '1.250 TL son fiyat' },
    ]);
    expect(linkSegments('javascript:alert(1)', 'bg', hosts)).toEqual([
      { type: 'text', text: 'javascript:alert(1)' },
    ]);
  });
});

describe('counterpartName', () => {
  const base = { id: 'x', market: 'TR' as const, avatarUrl: null };
  it('silinmiş veya adsız karşı taraf null', () => {
    expect(counterpartName({ ...base, displayName: 'Ayşe', available: true })).toBe('Ayşe');
    expect(counterpartName({ ...base, displayName: '', available: false })).toBeNull();
    expect(counterpartName({ ...base, displayName: 'Ayşe', available: false })).toBeNull();
  });
});
