import { describe, expect, it } from 'vitest';
import {
  allowedDelivery,
  deliveryRequired,
  LISTING_TYPES,
  listingIdFromParam,
  listingSlugParam,
  placeRequired,
  priceRequired,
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
