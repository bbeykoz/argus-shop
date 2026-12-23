import { describe, expect, it } from 'vitest';
import {
  allowedDelivery,
  deliveryRequired,
  LISTING_TYPES,
  listingIdFromParam,
  listingSlugParam,
  placeRequired,
  priceRequired,
  canRenew,
  listingActions,
  renewCheck,
  safePaymentAllowed,
  tradeOptionsAllowed,
} from './listing.js';

const ID = '01930000-0000-7000-8000-000000000001';

describe('ilan kuralları', () => {
  it('teslimat ve Güvenli Öde ilan tipine göre', () => {
    expect(allowedDelivery('DIGITAL')).toEqual(['DIGITAL']);
    expect(allowedDelivery('PHYSICAL')).toEqual(['PICKUP', 'SHIPPING']);
    expect(LISTING_TYPES.filter(deliveryRequired)).toEqual(['PHYSICAL', 'DIGITAL']);
    expect(LISTING_TYPES.filter(safePaymentAllowed)).toEqual([
      'PHYSICAL',
      'REAL_ESTATE',
      'VEHICLE',
      'DIGITAL',
    ]);
    expect(LISTING_TYPES.filter((t) => !priceRequired(t))).toEqual(['JOB']);
    expect(LISTING_TYPES.filter((t) => !placeRequired(t))).toEqual(['DIGITAL']);
    expect(LISTING_TYPES.filter((t) => !tradeOptionsAllowed(t))).toEqual(['JOB']);
  });

  it('adres parçası: slug ve kimlik', () => {
    expect(listingSlugParam('kirmizi-bisiklet', ID)).toBe(`kirmizi-bisiklet-${ID}`);
    expect(listingSlugParam('', ID)).toBe(ID);
    expect(listingIdFromParam(`kirmizi-bisiklet-${ID}`)).toBe(ID);
    expect(listingIdFromParam(ID.toUpperCase())).toBe(ID);
    expect(listingIdFromParam('kirmizi-bisiklet')).toBeUndefined();
    expect(listingIdFromParam(`${ID}-x`)).toBeUndefined();
  });
});

describe('yenileme ve İlanlarım işlemleri', () => {
  const rules = { renewWindowDays: 7, expiredRenewDays: 30 };
  const now = new Date('2026-12-08T12:00:00Z');
  const days = (n: number) => new Date(now.getTime() + n * 86_400_000).toISOString();

  it('renewCheck: pencere öncesi ve çok geç', () => {
    expect(renewCheck('ACTIVE', days(8), rules, now)).toEqual({
      ok: false,
      key: 'renewNotYet',
      days: 7,
    });
    expect(renewCheck('EXPIRED', new Date(days(-31)), rules, now)).toEqual({
      ok: false,
      key: 'renewTooLate',
      days: 30,
    });
    expect(renewCheck('ACTIVE', null, rules, now)).toEqual({ ok: true });
  });

  it('durum ve süreye göre', () => {
    expect(listingActions({ status: 'DRAFT', expiresAt: null }, rules, now)).toEqual([
      'edit',
      'publish',
      'delete',
    ]);
    expect(listingActions({ status: 'ACTIVE', expiresAt: days(20) }, rules, now)).toEqual([
      'edit',
      'deactivate',
      'sold',
    ]);
    expect(listingActions({ status: 'ACTIVE', expiresAt: days(3) }, rules, now)).toEqual([
      'edit',
      'renew',
      'deactivate',
      'sold',
    ]);
    expect(listingActions({ status: 'PASSIVE', expiresAt: days(3) }, rules, now)).toEqual([
      'edit',
      'activate',
      'sold',
    ]);
    expect(listingActions({ status: 'PASSIVE', expiresAt: days(-1) }, rules, now)).toEqual([
      'edit',
      'sold',
    ]);
    expect(listingActions({ status: 'EXPIRED', expiresAt: days(-10) }, rules, now)).toEqual([
      'renew',
    ]);
    expect(listingActions({ status: 'EXPIRED', expiresAt: days(-40) }, rules, now)).toEqual([
      'publish',
    ]);
    expect(listingActions({ status: 'REJECTED', expiresAt: null }, rules, now)).toEqual([
      'edit',
      'publish',
    ]);
    expect(listingActions({ status: 'PENDING_REVIEW', expiresAt: null }, rules, now)).toEqual([
      'edit',
    ]);
    expect(listingActions({ status: 'SOLD', expiresAt: days(5) }, rules, now)).toEqual([]);
  });

  it('yenileme penceresi', () => {
    expect(canRenew('ACTIVE', null, rules, now)).toBe(true);
    expect(canRenew('ACTIVE', days(7), rules, now)).toBe(true);
    expect(canRenew('ACTIVE', days(8), rules, now)).toBe(false);
    expect(canRenew('EXPIRED', days(-30), rules, now)).toBe(true);
    expect(canRenew('SOLD', days(1), rules, now)).toBe(false);
  });
});
