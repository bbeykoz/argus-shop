import { describe, expect, it } from 'vitest';
import {
  areaLinkState,
  mapFeatures,
  mapFont,
  mapScope,
  mapSide,
  placeLinkState,
  type MapPlace,
} from './map-search';

const place = (id: string, count = 1, minor: number | null = 2_500_000): MapPlace => ({
  id,
  name: `Ad ${id}`,
  province: 'İl',
  lat: 40,
  lng: 29,
  count,
  minPrice: minor === null ? null : { amountMinor: minor, currency: 'TRY' },
});
const state = { categoryId: 'kat', placeId: 'kadikoy', q: 'moda', page: 3, attributes: {} };

describe('haritada arama', () => {
  it('harita, seçili yerin dışındaki ilçeleri de gösterir; yazılan metin yer sayılmaz', () => {
    expect(mapScope({ ...state, sort: 'nearest' })).toEqual({
      categoryId: 'kat',
      q: 'moda',
      interpret: false,
      attributes: {},
    });
    // Yer seçili değilse metindeki yer adı aramadaki gibi yorumlanır.
    const { placeId: _placeId, ...free } = state;
    expect(mapScope(free)).toEqual({ categoryId: 'kat', q: 'moda', attributes: {} });
  });

  it('ilçe bağlantısı ilk sayfayı ve haritayı açar; süzgeçler kalır', () => {
    expect(placeLinkState({ ...state, priceMin: 5 }, 'sisli', null)).toEqual({
      categoryId: 'kat',
      q: 'moda',
      priceMin: 5,
      placeId: 'sisli',
      view: 'map',
      attributes: {},
    });
  });

  it('çizilen alan seçili yerin yerine geçer; ilçe seçilince alan düşer', () => {
    const drawn = '41_29_40_28_42_28';
    expect(areaLinkState(state, drawn, null)).toEqual({
      categoryId: 'kat',
      q: 'moda',
      drawn,
      view: 'map',
      attributes: {},
    });
    const { placeId: _placeId, ...free } = state;
    expect(placeLinkState({ ...free, drawn }, 'sisli', null)).not.toHaveProperty('drawn');
    expect(mapScope({ ...free, drawn })).toMatchObject({ drawn });
  });

  it('metinden çıkarılan yer adı bağlantıda metinden düşer', () => {
    const typed = { categoryId: 'kat', q: 'kadıköy 2+1', attributes: {} };
    expect(placeLinkState(typed, 'sisli', { text: '2+1' })).toMatchObject({ q: '2+1' });
    expect(placeLinkState(typed, 'sisli', { text: '' })).not.toHaveProperty('q');
  });

  it('baloncuk: sayı ve kısa fiyat; fiyatsız ilçede yalnızca ad', () => {
    const { features } = mapFeatures([place('a', 1852), place('b', 1, null)], 'tr');
    expect(features[0]).toMatchObject({
      geometry: { type: 'Point', coordinates: [29, 40] },
      properties: { id: 'a', count: 1852, countLabel: '1.852' },
    });
    expect(features[0]!.properties.label.replace(/\u00a0/g, ' ')).toBe('Ad a\n₺25 B+');
    expect(features[1]!.properties.label).toBe('Ad b');
  });
});

describe('mapFont', () => {
  it('eğik yazıyı seçmez, kalını yeğler', () => {
    const italic = ['Noto Sans Italic'];
    const regular = ['Noto Sans Regular'];
    const bold = ['Noto Sans Bold'];
    expect(mapFont([italic, regular, bold])).toEqual(bold);
    expect(mapFont([italic, regular])).toEqual(regular);
    expect(mapFont([italic])).toEqual(italic);
  });

  it('ifade olan ya da yazılmamış yazı tipini atlar', () => {
    expect(mapFont([undefined, ['step', ['zoom'], 1], 'x'])).toBeNull();
  });
});

describe('mapSide', () => {
  const istanbul = { id: 'ist', name: 'İstanbul' };
  const rize = { id: 'riz', name: 'Rize' };
  const chosen = {
    provinces: [istanbul, rize],
    provinceId: null as string | null,
    districtId: null as string | null,
    districts: [] as { id: string; name: string }[],
  };
  const places = [place('kadikoy'), place('cankaya')];

  it('alan çizildiyse içindeki ilçeler ve ilanları', () => {
    expect(mapSide(places, chosen, ['cankaya', 'ilansiz'])).toEqual({
      kind: 'listings',
      districts: [places[1]],
      name: null,
    });
    expect(mapSide(places, chosen, [])).toMatchObject({ kind: 'listings', districts: [] });
  });

  it('yer seçilmemişken bütün ilçeler', () => {
    expect(mapSide(places, chosen)).toEqual({ kind: 'districts', districts: places, name: null });
  });

  it('il seçiliyken yalnız o ilin ilçeleri; ilan ve sayfa numarası yok', () => {
    const inIstanbul = {
      ...chosen,
      provinceId: 'ist',
      districts: [{ id: 'kadikoy', name: 'Kadıköy' }],
    };
    expect(mapSide(places, inIstanbul)).toEqual({
      kind: 'districts',
      districts: [places[0]],
      name: null,
    });
    expect(mapSide(places, { ...inIstanbul, districtId: 'kadikoy' })).toMatchObject({
      kind: 'listings',
      name: 'Kadıköy',
    });
  });

  it('ildeki ilanların hiçbirinde ilçe yoksa boş liste yerine ilin ilanları', () => {
    const inRize = {
      ...chosen,
      provinceId: 'riz',
      districts: [{ id: 'ardesen', name: 'Ardeşen' }],
    };
    expect(mapSide(places, inRize)).toEqual({ kind: 'listings', districts: [], name: 'Rize' });
    expect(mapSide([], chosen)).toEqual({ kind: 'listings', districts: [], name: null });
  });
});
