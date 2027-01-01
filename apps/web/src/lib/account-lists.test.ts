import { describe, expect, it } from 'vitest';
import { FAVORITE_SORTS, listQuery, oneOf, queryOf } from './account-lists';

describe('hesap listelerinin adresi', () => {
  it('arama metni kırpılır ve sınırlanır', () => {
    expect(listQuery('  bot ')).toBe('bot');
    expect(listQuery(' ')).toBeUndefined();
    expect(listQuery(['a', 'b'])).toBeUndefined();
    expect(listQuery('a'.repeat(150))).toHaveLength(100);
  });

  it('tanınmayan seçim yok sayılır', () => {
    expect(oneOf(FAVORITE_SORTS, 'drop')).toBe('drop');
    expect(oneOf(FAVORITE_SORTS, 'x')).toBeUndefined();
  });

  it('boş alan adrese yazılmaz', () => {
    expect(queryOf({ q: 'bot', sort: undefined, list: '' })).toEqual({ q: 'bot' });
  });
});
