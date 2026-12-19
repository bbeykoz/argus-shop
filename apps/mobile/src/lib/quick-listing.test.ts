import { getMarketConfig } from '@argus/config';
import type { AttributeDef } from './api/sell-types';
import {
  depositMode,
  depositRange,
  detailsIssues,
  detailsPayload,
  EMPTY_DRAFT,
  firstStepWithIssues,
  isMobileType,
  locationIssues,
  locationPayload,
  photoIssues,
  photoLimits,
  priceIssues,
  pricePayload,
  stepForField,
  stepsFor,
  type QuickDraft,
} from './quick-listing';

const photo = (n: number) => ({ id: `p${n}`, uri: `file:///p${n}.jpg`, width: 10, height: 10 });
const shoes = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Ayakkabı',
  parents: ['Moda'],
  listingType: 'PHYSICAL' as const,
  keys: ['fashion', 'shoes'],
};
const car = {
  ...shoes,
  name: 'Otomobil',
  listingType: 'VEHICLE' as const,
  keys: ['vehicles', 'cars'],
};
const SIZE = {
  key: 'size',
  type: 'SELECT',
  name: 'Numara',
  unit: null,
  hint: null,
  required: true,
  dependsOn: null,
  min: null,
  max: null,
  maxLength: null,
  options: [],
} as AttributeDef;

const draft = (patch: Partial<QuickDraft> = {}): QuickDraft => ({ ...EMPTY_DRAFT, ...patch });
const ctx = (type: 'PHYSICAL' | 'VEHICLE' | 'SERVICE' = 'PHYSICAL', keys = shoes.keys) => ({
  market: 'TR' as const,
  locale: 'tr' as const,
  type,
  categoryKeys: keys,
});

describe('adımlar ve türler', () => {
  it('dijital ve iş ilanı mobilde verilmez; dijitalde konum adımı yok', () => {
    expect(
      ['PHYSICAL', 'VEHICLE', 'REAL_ESTATE', 'SERVICE'].every((t) => isMobileType(t as never)),
    ).toBe(true);
    expect(isMobileType('DIGITAL')).toBe(false);
    expect(isMobileType('JOB')).toBe(false);
    expect(stepsFor('PHYSICAL')).toContain('location');
    expect(stepsFor('DIGITAL')).not.toContain('location');
    expect(stepsFor(null)).toHaveLength(5);
  });

  it('API alanını adımına eşler', () => {
    expect(stepForField('photos')).toBe('photos');
    expect(stepForField('depositMinor')).toBe('price');
    expect(stepForField('placeId')).toBe('location');
    expect(stepForField('attributes')).toBe('details');
    expect(
      firstStepWithIssues({
        photos: {},
        details: {},
        price: { x: 'y' },
        location: { a: 'b' },
        preview: {},
      }),
    ).toBe('price');
    expect(
      firstStepWithIssues({ photos: {}, details: {}, price: {}, location: {}, preview: {} }),
    ).toBeNull();
  });
});

describe('fotoğraflar', () => {
  it('en az bir, en çok market sınırı kadar', () => {
    const { max } = photoLimits('TR', null);
    expect(max).toBe(getMarketConfig('TR').listing.photos.max);
    expect(photoLimits('TR', 'SERVICE').min).toBe(1);
    expect(photoIssues(draft(), 'TR')).toEqual({ photos: 'photosMin' });
    expect(photoIssues(draft({ photos: [photo(1)] }), 'TR')).toEqual({});
    const many = Array.from({ length: max + 1 }, (_, i) => photo(i));
    expect(photoIssues(draft({ photos: many }), 'TR')).toEqual({ photos: 'photosMax' });
  });
});

describe('ayrıntılar', () => {
  it('başlık, kategori, açıklama ve alanları denetler; gövdeyi kurar', () => {
    expect(detailsIssues(draft({ title: 'kısa' }), [SIZE], 'tr')).toEqual({
      title: 'title',
      categoryId: 'category',
      description: 'description',
      'attributes.size': 'attribute.required',
    });
    const ok = draft({
      title: '  Nike Air Max 42 numara  ',
      category: shoes,
      description: 'Az giyildi, kutusuyla birlikte gönderilir.',
      attributes: { size: '42' },
    });
    expect(detailsIssues(ok, [SIZE], 'tr')).toEqual({});
    expect(
      detailsIssues({ ...ok, category: { ...shoes, listingType: 'DIGITAL' } }, [], 'tr'),
    ).toEqual({
      categoryId: 'categoryWeb',
    });
    expect(detailsPayload(ok, [SIZE], 'tr')).toEqual({
      categoryId: shoes.id,
      title: 'Nike Air Max 42 numara',
      description: 'Az giyildi, kutusuyla birlikte gönderilir.',
      attributes: { size: '42' },
    });
  });
});

describe('fiyat', () => {
  it('fiyat, teslimat ve gövde (ürün)', () => {
    expect(priceIssues(draft({ priceText: 'abc' }), ctx())).toEqual({
      priceMinor: 'priceInvalid',
      delivery: 'delivery',
    });
    expect(priceIssues(draft({ priceText: '' }), ctx('SERVICE'))).toEqual({
      priceMinor: 'priceRequired',
    });
    const ok = draft({
      priceText: '1.250,50',
      delivery: ['SHIPPING'],
      safePayment: true,
      negotiable: true,
      parcelSize: 'S',
      shippingPayer: 'SELLER',
    });
    expect(priceIssues(ok, ctx())).toEqual({});
    expect(pricePayload(ok, ctx())).toEqual({
      priceMinor: 125050,
      negotiable: true,
      swap: false,
      delivery: ['SHIPPING'],
      safePayment: true,
      parcelSize: 'S',
      shippingPayer: 'SELLER',
    });
    // Hizmette Güvenli Öde yok; izin verilmeyen teslimat gönderilmez.
    expect(
      pricePayload({ ...ok, delivery: ['DIGITAL' as never, 'PICKUP'] }, ctx('SERVICE')),
    ).toMatchObject({
      safePayment: false,
      delivery: ['PICKUP'],
    });
  });

  it('kapora kategorisinde Güvenli Öde kaporadır ve aralığı denetlenir', () => {
    const vehicle = ctx('VEHICLE', car.keys);
    expect(depositMode(vehicle)).toBe(true);
    expect(depositMode(ctx())).toBe(false);
    const base = draft({ priceText: '850.000', safePayment: true });
    const range = depositRange(base, vehicle)!;
    expect(range.minMinor).toBeGreaterThan(0);
    expect(priceIssues({ ...base, depositText: '1' }, vehicle)).toEqual({
      depositMinor: 'depositRange',
    });
    expect(priceIssues({ ...base, priceText: '' }, vehicle)).toMatchObject({
      depositMinor: 'depositPrice',
    });
    const ok = { ...base, depositText: String(range.minMinor / 100) };
    expect(priceIssues(ok, vehicle)).toEqual({});
    expect(pricePayload(ok, vehicle)).toMatchObject({
      depositMinor: range.minMinor,
      safePayment: true,
    });
    expect(pricePayload({ ...ok, safePayment: false }, vehicle)).toMatchObject({
      depositMinor: null,
    });
  });
});

describe('konum', () => {
  it('ilçe zorunlu; mahalle isteğe bağlı', () => {
    expect(locationIssues(draft(), 'PHYSICAL')).toEqual({ placeId: 'place' });
    expect(locationIssues(draft(), 'DIGITAL')).toEqual({});
    expect(
      locationIssues(
        draft({ place: { id: 'x', name: 'Kadıköy' }, neighborhood: 'x'.repeat(101) }),
        'PHYSICAL',
      ),
    ).toEqual({ neighborhood: 'neighborhood' });
    expect(
      locationPayload(draft({ place: { id: 'x', name: 'K' }, neighborhood: ' Moda ' })),
    ).toEqual({
      placeId: 'x',
      neighborhood: 'Moda',
    });
    expect(locationPayload(draft())).toEqual({ placeId: null, neighborhood: null });
  });
});
