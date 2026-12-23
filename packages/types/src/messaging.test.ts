import { describe, expect, it } from 'vitest';
import { counterpartName, lastReadMine, mergeMessages, withLatestOffers } from './messaging.js';

interface Offer {
  readonly id: string;
  readonly status: string;
}

interface Message {
  readonly id: string;
  readonly kind: string;
  readonly fromMe: boolean;
  readonly body: string;
  readonly offer: Offer | null;
  readonly createdAt: string;
}

const offer = (status: string): Offer => ({ id: 'tr_o1', status });

const message = (id: string, at: string, extra: Partial<Message> = {}): Message => ({
  id,
  kind: 'TEXT',
  fromMe: true,
  body: id,
  offer: null,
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

describe('counterpartName', () => {
  it('silinmiş veya adsız karşı taraf null', () => {
    expect(counterpartName({ displayName: 'Ayşe', available: true })).toBe('Ayşe');
    expect(counterpartName({ displayName: '', available: false })).toBeNull();
    expect(counterpartName({ displayName: 'Ayşe', available: false })).toBeNull();
  });
});
