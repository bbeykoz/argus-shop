import { describe, expect, it } from 'vitest';
import {
  canManage,
  hasRole,
  isStaff,
  marketFromSegment,
  marketSegment,
  NAV_GROUPS,
  NAV_ITEMS,
  navFor,
  navGroups,
  type Staff,
} from './staff';

const staff = (overrides: Partial<Staff> = {}): Staff => ({
  id: 'tr_1',
  market: 'TR',
  locale: 'tr',
  email: 'a@example.com',
  displayName: null,
  twoFactorEnabled: true,
  staffRoles: ['CATALOG_ADMIN'],
  staffMarkets: ['TR'],
  ...overrides,
});

describe('personel yetkileri', () => {
  it('ADMIN her rolü kapsar', () => {
    expect(hasRole(staff(), 'CATALOG_ADMIN')).toBe(true);
    expect(hasRole(staff(), 'MODERATOR')).toBe(false);
    expect(hasRole(staff({ staffRoles: ['ADMIN'] }), 'MODERATOR')).toBe(true);
    expect(hasRole(staff(), ['MODERATOR', 'CATALOG_ADMIN'])).toBe(true);
    expect(hasRole(staff(), ['MODERATOR', 'FINANCE'])).toBe(false);
  });

  it('personel: en az bir rol ve market', () => {
    expect(isStaff(staff())).toBe(true);
    expect(isStaff(staff({ staffRoles: [] }))).toBe(false);
    expect(isStaff(staff({ staffMarkets: [] }))).toBe(false);
    expect(canManage(staff(), 'TR')).toBe(true);
    expect(canManage(staff(), 'BG')).toBe(false);
  });

  it('menü role göre', () => {
    expect(navFor(staff()).map((i) => i.key)).toEqual(['catalog']);
    expect(navFor(staff({ staffRoles: ['FINANCE'] })).map((i) => i.key)).toEqual([
      'users',
      'analytics',
      'finance',
      'withdrawals',
      'paymentCommands',
      'reconciliation',
      'financeReports',
      'invoices',
      'promotions',
      'coupons',
      'stores',
    ]);
    expect(navFor(staff({ staffRoles: ['MODERATOR'] })).map((i) => i.key)).toEqual([
      'users',
      'moderation',
      'videos',
      'reports',
      'messageReports',
      'reviews',
      'questions',
      'buyRequests',
      'penaltyAppeals',
      'dsaNotices',
      'transparency',
    ]);
    expect(navFor(staff({ staffRoles: ['ADMIN'] })).map((i) => i.key)).toEqual([
      'users',
      'catalog',
      'moderation',
      'videos',
      'reports',
      'messageReports',
      'reviews',
      'questions',
      'buyRequests',
      'penaltyAppeals',
      'dsaNotices',
      'transparency',
      'mediation',
      'support',
      'disputes',
      'risk',
      'phishing',
      'businessReviews',
      'analytics',
      'finance',
      'withdrawals',
      'paymentCommands',
      'reconciliation',
      'financeReports',
      'invoices',
      'promotions',
      'coupons',
      'stores',
      'ads',
      'newsletter',
      'rules',
      'fees',
      'settings',
      'legal',
      'faq',
      'auditLog',
    ]);
    expect(navFor(staff({ staffRoles: ['SUPPORT'] })).map((i) => i.key)).toEqual([
      'users',
      'mediation',
      'support',
    ]);
    expect(navFor(staff({ staffRoles: ['ARBITER'] })).map((i) => i.key)).toEqual([
      'users',
      'disputes',
    ]);
    expect(navFor(staff({ staffRoles: ['RISK'] })).map((i) => i.key)).toEqual([
      'users',
      'risk',
      'phishing',
      'businessReviews',
    ]);
    expect(navFor(staff({ staffRoles: [] }))).toEqual([]);
  });

  it('menü başlıkları: boş başlık yok, her bölüm bir kez', () => {
    const admin = navGroups(staff({ staffRoles: ['ADMIN'] }));
    expect(admin.map((g) => g.group)).toEqual([...NAV_GROUPS]);
    expect(admin.flatMap((g) => g.items)).toHaveLength(NAV_ITEMS.length);
    expect(navGroups(staff({ staffRoles: ['SUPPORT'] }))).toMatchObject([
      { group: 'care', items: [{ key: 'mediation' }, { key: 'support' }] },
      { group: 'people', items: [{ key: 'users' }] },
    ]);
    expect(navGroups(staff({ staffRoles: [] }))).toEqual([]);
  });

  it('adres parçası ↔ market', () => {
    expect(marketFromSegment('bg')).toBe('BG');
    expect(marketFromSegment('TR')).toBe('TR');
    expect(marketFromSegment('de')).toBeUndefined();
    expect(marketFromSegment(undefined)).toBeUndefined();
    expect(marketSegment('BG')).toBe('bg');
  });
});
