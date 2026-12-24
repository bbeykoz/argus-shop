import {
  actionRequest,
  actionTarget,
  myListingActions,
  statusTabs,
  totalCount,
} from './my-listings';

const NOW = new Date('2026-12-24T10:00:00Z');
const days = (n: number) => new Date(NOW.getTime() + n * 86_400_000).toISOString();

describe('İlanlarım', () => {
  it('işlemler ortak kuraldan; hesap kısıtı yayın işlemlerini kaldırır', () => {
    expect(myListingActions({ status: 'DRAFT', expiresAt: null }, 'TR', 'ACTIVE', NOW)).toEqual([
      'edit',
      'publish',
      'delete',
    ]);
    const active = myListingActions({ status: 'ACTIVE', expiresAt: days(2) }, 'TR', 'ACTIVE', NOW);
    expect(active).toEqual(expect.arrayContaining(['edit', 'renew', 'deactivate', 'sold']));
    expect(
      myListingActions({ status: 'PASSIVE', expiresAt: days(20) }, 'BG', 'ACTIVE', NOW),
    ).toContain('activate');
    expect(myListingActions({ status: 'DRAFT', expiresAt: null }, 'TR', 'BANNED', NOW)).toEqual([]);
  });

  it('taslak ve reddedilen ilan formda, yayındaki ilan sitede düzenlenir', () => {
    expect(actionTarget('edit', 'DRAFT')).toBe('sell');
    expect(actionTarget('publish', 'REJECTED')).toBe('sell');
    expect(actionTarget('edit', 'ACTIVE')).toBe('site');
    expect(actionTarget('publish', 'EXPIRED')).toBe('request');
    expect(actionTarget('renew', 'ACTIVE')).toBe('request');
    expect(actionTarget('delete', 'DRAFT')).toBe('confirmDelete');
  });

  it('istekler', () => {
    expect(actionRequest('L1', 'renew')).toEqual({
      path: '/v1/me/listings/L1/renew',
      method: 'POST',
    });
    expect(actionRequest('L1', 'delete')).toEqual({ path: '/v1/me/listings/L1', method: 'DELETE' });
    expect(actionRequest('L1', 'edit')).toBeNull();
  });

  it('sekmeler: Tümü ve ilanı olan durumlar sabit sırayla; toplam', () => {
    expect(statusTabs(null)).toEqual([null]);
    expect(statusTabs({ SOLD: 1, DRAFT: 2, ACTIVE: 0 })).toEqual([null, 'DRAFT', 'SOLD']);
    expect(totalCount({ SOLD: 1, DRAFT: 2 })).toBe(3);
    expect(totalCount(null)).toBe(0);
  });
});
