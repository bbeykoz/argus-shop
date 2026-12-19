import type { MessageView, OfferView } from './api/messaging-types';
import {
  counterpartName,
  deviceTimeZone,
  lastReadMine,
  mergeMessages,
  withLatestOffers,
} from './messaging';

const message = (id: string, at: string, overrides: Partial<MessageView> = {}): MessageView => ({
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
  ...overrides,
});

const offer = (status: OfferView['status']): OfferView => ({
  id: 'o1',
  side: 'BUYER',
  fromMe: true,
  amount: { amountMinor: 100_00, currency: 'TRY' },
  status,
  expiresAt: '2026-12-20T10:00:00.000Z',
  canRespond: false,
});

describe('mesaj yardımcıları', () => {
  it('iletileri kimliğe göre tekil ve zamana göre sıralı birleştirir; son gelen kalır', () => {
    const merged = mergeMessages(
      [message('b', '2026-12-19T10:02:00Z'), message('a', '2026-12-19T10:01:00Z')],
      [
        message('b', '2026-12-19T10:02:00Z', { body: 'yeni' }),
        message('c', '2026-12-19T10:02:00Z'),
      ],
    );
    expect(merged.map((m) => m.id)).toEqual(['a', 'b', 'c']);
    expect(merged[1]!.body).toBe('yeni');
  });

  it('teklifin son durumu bütün kartlara yayılır', () => {
    const shown = withLatestOffers([
      message('a', '1', { kind: 'OFFER', offer: offer('PENDING') }),
      message('b', '2'),
      message('c', '3', { kind: 'OFFER', offer: offer('ACCEPTED') }),
    ]);
    expect(shown.map((m) => m.offer?.status ?? null)).toEqual(['ACCEPTED', null, 'ACCEPTED']);
  });

  it('karşı tarafın okuduğu son iletim', () => {
    const list = [
      message('a', '2026-12-19T10:01:00Z'),
      message('b', '2026-12-19T10:02:00Z', { fromMe: false }),
      message('c', '2026-12-19T10:03:00Z'),
    ];
    expect(lastReadMine(list, null)).toBeNull();
    expect(lastReadMine(list, '2026-12-19T10:02:30Z')).toBe('a');
    expect(lastReadMine(list, '2026-12-19T10:05:00Z')).toBe('c');
  });

  it('görünen ad ve saat dilimi', () => {
    const base = { id: 'u', market: 'TR' as const, avatarUrl: null };
    expect(counterpartName({ ...base, displayName: 'Ayşe', available: true })).toBe('Ayşe');
    expect(counterpartName({ ...base, displayName: 'Ayşe', available: false })).toBeNull();
    expect(counterpartName({ ...base, displayName: null, available: true })).toBeNull();
    expect(deviceTimeZone()).toEqual(expect.any(String));
  });
});
