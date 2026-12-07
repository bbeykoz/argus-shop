import { describe, expect, it } from 'vitest';
import { fitWithin, isHeic, jpegName } from './image-size';
import { canRenew, listingActions } from './listing-actions';

const rules = { renewWindowDays: 7, expiredRenewDays: 30 };
const now = new Date('2026-12-08T12:00:00Z');
const days = (n: number) => new Date(now.getTime() + n * 86_400_000).toISOString();

describe('ilan işlemleri', () => {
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

describe('fotoğraf hazırlığı', () => {
  it('oranı koruyarak küçültür, büyütmez', () => {
    expect(fitWithin(4032, 3024)).toEqual({ width: 2560, height: 1920 });
    expect(fitWithin(1000, 3000, 1500)).toEqual({ width: 500, height: 1500 });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(10_000, 1, 100)).toEqual({ width: 100, height: 1 });
  });

  it('HEIC tanıma ve dosya adı', () => {
    expect(isHeic('IMG_1.HEIC', '')).toBe(true);
    expect(isHeic('x', 'image/heif')).toBe(true);
    expect(isHeic('x.jpg', 'image/jpeg')).toBe(false);
    expect(jpegName('IMG_1.HEIC')).toBe('IMG_1.jpg');
    expect(jpegName('photo')).toBe('photo.jpg');
    expect(jpegName('.heic')).toBe('photo.jpg');
  });
});
