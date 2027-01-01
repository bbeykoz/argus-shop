import { describe, expect, it } from 'vitest';
import type { PlaceRow } from '../places/places.service.js';
import {
  buildMapQuery,
  drawnDistricts,
  mapDistricts,
  mapPlaces,
  readMapCounts,
} from './search-map.js';
import type { QueryPlan } from './search-query.js';

const row = (id: string, level: number, parentId: string | null, at?: number): PlaceRow => ({
  id,
  code: id,
  parentId,
  level,
  name: `Кирил ${id}`,
  nameLatin: `Ad ${id}`,
  lat: at ?? null,
  lng: at ?? null,
});
const ROWS = [
  row('ist', 1, null, 41),
  row('kad', 2, 'ist', 40),
  row('sis', 2, 'ist', 42),
  row('yok', 2, 'ist'),
  row('koy', 3, 'kad', 39),
];
const plan: QueryPlan = {
  params: { priceMin: 5, attributes: { rooms: { values: ['2-1'] } } },
  text: null,
  placeId: null,
  origin: null,
  attributes: [{ key: 'rooms', type: 'SELECT' }],
  childCategories: [],
};

describe('haritada arama', () => {
  it('yalnızca konumu bilinen ilçeler; il ve yerleşim sayılmaz', () => {
    expect(mapDistricts(ROWS).map((r) => r.id)).toEqual(['kad', 'sis']);
  });

  it('çizilen alan: merkezi içinde kalan ilçeler, yoksa en yakını', () => {
    expect(drawnDistricts(ROWS, '39_39_43_39_43_43_39_43')).toEqual(['kad', 'sis']);
    expect(drawnDistricts(ROWS, '39.5_39.5_40.5_39.5_40.5_40.5_39.5_40.5')).toEqual(['kad']);
    expect(drawnDistricts(ROWS, '42.2_42.2_42.3_42.2_42.3_42.3')).toEqual(['sis']);
    expect(drawnDistricts(ROWS, 'bozuk')).toEqual([]);
  });

  it('istek bütün süzgeçleri uygular ve tam sayar; ilan döndürmez', () => {
    const request = buildMapQuery(plan, ['kad', 'sis']);
    expect(request).toMatchObject({
      size: 0,
      track_total_hits: true,
      aggs: {
        places: {
          terms: { field: 'placePath', include: ['kad', 'sis'], size: 2 },
          aggs: { minPrice: { min: { field: 'priceMinor' } } },
        },
      },
    });
    const filters = JSON.stringify(request.query);
    expect(filters).toContain('"priceMinor"');
    expect(filters).toContain('2-1');
    expect(request.post_filter).toBeUndefined();
  });

  it('sayılar toplamı verir; yeri haritada olmayan ilanlar ayrıca söylenir', () => {
    const counts = readMapCounts({
      hits: { total: { value: 9, relation: 'eq' }, hits: [] },
      aggregations: {
        places: {
          buckets: [
            { key: 'sis', doc_count: 5, minPrice: { value: 100 } },
            { key: 'kad', doc_count: 1, minPrice: { value: null } },
          ],
        },
      },
    } as never);
    expect(counts.total).toBe(9);
    expect(counts.unplaced).toBe(3);
    expect(mapPlaces(ROWS, counts.places, 'TRY', 'tr')).toEqual([
      {
        id: 'sis',
        name: 'Ad sis',
        province: 'Ad ist',
        lat: 42,
        lng: 42,
        count: 5,
        minPrice: { amountMinor: 100, currency: 'TRY' },
      },
      { id: 'kad', name: 'Ad kad', province: 'Ad ist', lat: 40, lng: 40, count: 1, minPrice: null },
    ]);
    expect(mapPlaces(ROWS, counts.places, 'EUR', 'bg')[0]).toMatchObject({ name: 'Кирил sis' });
  });
});
