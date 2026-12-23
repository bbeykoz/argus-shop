import { describe, expect, it } from 'vitest';
import { allowedListingActions, bannerKey, isBlocked, standingOf } from './standing.js';

describe('standingOf', () => {
  it('yaptırım durumlarını eşler, diğerlerinde null', () => {
    expect(standingOf('RESTRICTED')).toBe('restricted');
    expect(standingOf('SUSPENDED')).toBe('suspended');
    expect(standingOf('BANNED')).toBe('banned');
    expect(standingOf('ACTIVE')).toBeNull();
    expect(standingOf('PENDING_DELETION')).toBeNull();
    expect(standingOf(undefined)).toBeNull();
  });
});

describe('isBlocked', () => {
  it('etkin hesapta hiçbir işlem kapalı değil', () => {
    expect(isBlocked('ACTIVE', 'publish')).toBe(false);
    expect(isBlocked(null, 'buy')).toBe(false);
  });

  it('kısıtlı hesap yayınlayamaz ve yeni sohbet açamaz; mevcut sohbet ve satın alma açık', () => {
    expect(isBlocked('RESTRICTED', 'publish')).toBe(true);
    expect(isBlocked('RESTRICTED', 'startConversation')).toBe(true);
    expect(isBlocked('RESTRICTED', 'message')).toBe(false);
    expect(isBlocked('RESTRICTED', 'buy')).toBe(false);
    expect(isBlocked('RESTRICTED', 'favorite')).toBe(false);
  });

  it('askıdaki ve kapatılan hesapta tüm işlemler kapalı', () => {
    for (const status of ['SUSPENDED', 'BANNED']) {
      expect(isBlocked(status, 'message')).toBe(true);
      expect(isBlocked(status, 'buy')).toBe(true);
      expect(isBlocked(status, 'saveSearch')).toBe(true);
    }
  });
});

describe('bannerKey', () => {
  it('süreli, süresiz ve kalıcı', () => {
    expect(bannerKey('restricted', '2027-01-01T00:00:00Z')).toBe('restricted');
    expect(bannerKey('suspended', null)).toBe('suspendedIndefinite');
    expect(bannerKey('banned', '2027-01-01T00:00:00Z')).toBe('banned');
  });
});

describe('allowedListingActions', () => {
  const all = ['edit', 'publish', 'renew', 'deactivate', 'activate', 'sold', 'delete'] as const;
  it('etkin hesapta hepsi, kısıtlıda yayın işlemleri hariç, askıda hiçbiri', () => {
    expect(allowedListingActions('ACTIVE', all)).toEqual(all);
    expect(allowedListingActions('RESTRICTED', all)).toEqual([
      'edit',
      'deactivate',
      'sold',
      'delete',
    ]);
    expect(allowedListingActions('SUSPENDED', all)).toEqual([]);
  });
});
