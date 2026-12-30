import { encodeId } from '@argus/types';
import { describe, expect, it } from 'vitest';
import {
  daysLeft,
  isRequestId,
  NOTE_STRIPS,
  requestListPath,
  requestListQuery,
  requestListState,
  tornStrips,
} from './buy-requests';
import type { CategoryNode } from './listing-api';

const root = { id: 'c1', slug: 'vasita', children: [] } as unknown as CategoryNode;
const tree = [root];
const UUID = '0190a000-0000-7000-8000-000000000001';

describe('alım ilanı listesi', () => {
  it('adresten bölüm ve sayfa; bilinmeyen değer yok sayılır', () => {
    expect(requestListState({}, tree)).toEqual({ root: null, page: 1 });
    expect(requestListState({ category: 'vasita', page: '3' }, tree)).toEqual({ root, page: 3 });
    expect(requestListState({ category: 'yok', page: '-1' }, tree)).toEqual({
      root: null,
      page: 1,
    });
    expect(requestListState({ page: '1000' }, tree).page).toBe(1);
  });

  it('varsayılan değer adrese yazılmaz; API sayfası sıfırdan başlar', () => {
    expect(requestListQuery({ root: null, page: 1 })).toEqual({});
    expect(requestListQuery({ root, page: 2 })).toEqual({ category: 'vasita', page: '2' });
    expect(requestListPath({ root: null, page: 1 })).toBe('/v1/buy-requests?page=0');
    expect(requestListPath({ root, page: 2 })).toBe('/v1/buy-requests?page=1&category=c1');
  });
});

describe('alım ilanı', () => {
  it('kalan gün yukarı yuvarlanır, son gün sıfırdır', () => {
    const now = Date.parse('2027-04-06T10:00:00Z');
    expect(daysLeft('2027-05-06T10:00:00Z', now)).toBe(30);
    expect(daysLeft('2027-04-07T11:00:00Z', now)).toBe(2);
    expect(daysLeft('2027-04-07T10:00:00Z', now)).toBe(0);
    expect(daysLeft('2027-04-01T10:00:00Z', now)).toBe(0);
  });

  it('öneri kadar şerit kopar, biri hep kalır', () => {
    expect(tornStrips(0).size).toBe(0);
    expect([...tornStrips(2)]).toEqual([2, 5]);
    expect(tornStrips(500).size).toBe(NOTE_STRIPS - 1);
    expect(Math.max(...tornStrips(500))).toBeLessThan(NOTE_STRIPS);
  });

  it('kimlik yalnızca genel kimlik biçiminde', () => {
    expect(isRequestId(encodeId('TR', UUID))).toBe(true);
    for (const value of [UUID, 'tr_../x', `${encodeId('TR', UUID)}/close`, null]) {
      expect(isRequestId(value)).toBe(false);
    }
  });
});
