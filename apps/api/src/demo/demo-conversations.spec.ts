import { MARKETS } from '@argus/types';
import { stableId } from '../catalog/seed/stable-id.js';
import type { ActivityListing } from './demo-activity.js';
import { createDemoConversations } from './demo-conversations.js';

const NOW = new Date('2026-12-27T12:00:00Z');
const KEYS = ['vehicles.cars', 'fashion.shoes', 'digital.epin', 'realEstate.housing', 'cosmetics'];

const listing = (n: number, sellerId: string): ActivityListing => ({
  id: stableId(`listing-${n}`),
  sellerId,
  categoryKey: KEYS[n % KEYS.length]!,
  title: `İlan ${n}`,
  priceMinor: 45_000n,
  savedPriceMinor: 45_000n,
  delivery: null,
  stocked: false,
  publishedAt: new Date(NOW.getTime() - 86_400_000),
});
const LISTINGS = [
  ...Array.from({ length: 30 }, (_, n) => listing(n, `seller-${n}`)),
  ...Array.from({ length: 10 }, (_, n) => listing(100 + n, 'owner')),
];

describe.each(MARKETS)('createDemoConversations (%s)', (market) => {
  const create = () =>
    createDemoConversations({
      market,
      locale: market === 'BG' ? 'bg' : 'tr',
      listings: LISTINGS,
      ownerId: 'owner',
      people: ['owner', 'ali', 'veli', 'can'],
      now: NOW,
    });
  const result = create();

  it('deneme hesabı dört sohbette alıcı, dört sohbette satıcıdır; kendisiyle yazışmaz', () => {
    expect(create()).toEqual(result);
    const sides = result.map((c) => c.ownerSide);
    expect(sides.filter((side) => side === 'BUYER')).toHaveLength(4);
    expect(sides.filter((side) => side === 'SELLER')).toHaveLength(4);
    expect(result.every((c) => c.sellerId !== c.buyerId)).toBe(true);
    expect(new Set(result.map((c) => c.id)).size).toBe(result.length);
  });

  it('iletiler sırayla, geçmişte ve pazarın dilinde; ilk ileti alıcının', () => {
    for (const { messages } of result) {
      expect(messages[0]!.side).toBe('BUYER');
      const times = messages.map((m) => m.createdAt.getTime());
      expect(times).toEqual(times.toSorted((a, b) => a - b));
      expect(times.at(-1)!).toBeLessThan(NOW.getTime());
      expect(messages.every((m) => /[а-я]/i.test(m.body) === (market === 'BG'))).toBe(true);
      expect(messages.every((m) => m.body.length <= 140)).toBe(true);
    }
  });
});
