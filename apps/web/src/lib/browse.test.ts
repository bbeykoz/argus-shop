import { describe, expect, it } from 'vitest';
import { browseHref, browseQuery, parseBrowseParams } from './browse';

const PLACE = '0193a5b2-7c1e-7f00-8a00-000000000001';

describe('liste filtreleri', () => {
  it('adres çubuğundan okur; geçersizleri yok sayar', () => {
    expect(
      parseBrowseParams(
        { place: PLACE, min: '1.500', max: ['2.000,50', 'x'], sort: 'priceAsc', cursor: PLACE },
        'TRY',
        'tr',
      ),
    ).toEqual({
      placeId: PLACE,
      priceMin: 150_000,
      priceMax: 200_050,
      sort: 'priceAsc',
      cursor: PLACE,
    });
    expect(
      parseBrowseParams({ place: '../x', min: 'abc', max: '', sort: 'random' }, 'EUR', 'bg'),
    ).toEqual({});
    expect(parseBrowseParams({ min: '12,5' }, 'EUR', 'bg')).toEqual({ priceMin: 1250 });
  });

  it('API sorgusu ve sayfa adresi', () => {
    const filters = {
      placeId: PLACE,
      priceMin: 150_000,
      priceMax: 200_050,
      sort: 'priceDesc' as const,
    };
    expect(browseQuery('cat', { ...filters, cursor: 'c' })).toBe(
      `category=cat&place=${PLACE}&priceMin=150000&priceMax=200050&sort=priceDesc&cursor=c`,
    );
    expect(browseQuery(undefined, {})).toBe('');
    const href = browseHref({ ...filters, cursor: 'c' }, 'TRY', 'tr');
    expect(href).toMatchObject({ place: PLACE, sort: 'priceDesc', cursor: 'c' });
    expect(parseBrowseParams(href, 'TRY', 'tr')).toMatchObject({
      priceMin: 150_000,
      priceMax: 200_050,
    });
    expect(browseHref({}, 'EUR', 'bg')).toEqual({});
  });
});
