import { describe, expect, it } from 'vitest';
import type { ListingCard } from './listing-api';
import { addRecent, parseRecent, RECENT_MAX, recentStorageKey } from './recently-viewed';

const card = (n: number): ListingCard => ({
  id: `0193a5b2-7c1e-7f00-8a00-${String(n).padStart(12, '0')}`,
  slug: `ilan-${n}`,
  title: `İlan ${n}`,
  status: 'ACTIVE',
  price: { amountMinor: 1000 * n, currency: 'TRY' },
  cover: n % 2 ? 'https://cdn.example/p/320.webp' : null,
  place: ['Kadıköy', 'İstanbul'],
  safePayment: false,
  publishedAt: '2026-12-08T10:00:00.000Z',
});

describe('son gezilenler', () => {
  it('market başına ayrı anahtar', () => {
    expect(recentStorageKey('BG')).toBe('argus:recent:BG');
  });

  it('başa ekler, tekrarı kaldırır, en fazla RECENT_MAX', () => {
    let list: ListingCard[] = [];
    for (let n = 1; n <= RECENT_MAX + 2; n += 1) list = addRecent(list, card(n));
    expect(list).toHaveLength(RECENT_MAX);
    expect(list[0]!.id).toBe(card(RECENT_MAX + 2).id);
    list = addRecent(list, card(5));
    expect(list[0]!.id).toBe(card(5).id);
    expect(list.filter((c) => c.id === card(5).id)).toHaveLength(1);
  });

  it('bozuk veri boş; geçersiz öğeler atılır', () => {
    expect(parseRecent(null)).toEqual([]);
    expect(parseRecent('{')).toEqual([]);
    expect(parseRecent('{"a":1}')).toEqual([]);
    const raw = JSON.stringify([
      card(1),
      { ...card(2), id: 'x' },
      { ...card(3), cover: 'javascript:alert(1)' },
      { ...card(4), status: 'DRAFT' },
      card(6),
    ]);
    expect(parseRecent(raw).map((c) => c.slug)).toEqual(['ilan-1', 'ilan-6']);
  });
});
