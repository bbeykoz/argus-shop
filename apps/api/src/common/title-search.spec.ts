import { favoriteViewSchema } from '../favorites/favorites.schemas.js';
import { listQuerySchema } from '../orders/orders.schemas.js';
import { idsAfter, inIdOrder, matchingIds, searchText } from './title-search.js';

describe('hesap listelerinde başlık araması', () => {
  const rows = [
    { id: 'a', title: 'Spor Ayakkabı', number: 10_000_001n },
    { id: 'b', title: 'Маратонки Найк' },
    { id: 'c', title: 'Ahşap masa', number: 10_000_003n },
  ];

  it('büyük harf, aksan ve alfabe farkı olmadan, kelime sırasına bakmadan bulur', () => {
    expect(matchingIds(rows, 'ayakkabi SPOR')).toEqual(['a']);
    expect(matchingIds(rows, 'maratonki')).toEqual(['b']);
    expect(matchingIds(rows, 'kapı')).toEqual([]);
  });

  it('ilan numarası yalnızca tam yazılınca', () => {
    expect(matchingIds(rows, '10000003')).toEqual(['c']);
    expect(matchingIds(rows, '1000')).toEqual([]);
  });

  it('sayfa: imleçten sonrası; kaybolan imleçte baştan', () => {
    expect(idsAfter(['a', 'b', 'c'], undefined, 2)).toEqual(['a', 'b']);
    expect(idsAfter(['a', 'b', 'c'], 'b', 2)).toEqual(['c']);
    expect(idsAfter(['a', 'b'], 'x', 1)).toEqual(['a']);
  });

  it('kimlik sırası; bulunmayan düşer', () => {
    expect(inIdOrder([{ id: 'a' }, { id: 'b' }], ['b', 'x', 'a'])).toEqual([
      { id: 'b' },
      { id: 'a' },
    ]);
  });

  it('arama metni kırpılır ve sınırlanır', () => {
    expect(searchText('  bot ')).toBe('bot');
    expect(searchText('   ')).toBeUndefined();
    expect(searchText(['x'])).toBeUndefined();
    expect(searchText('a'.repeat(200))).toHaveLength(100);
  });

  it('arama yazılmadan istenen liste geçerlidir', () => {
    expect(favoriteViewSchema.parse({})).toMatchObject({ sort: 'newest', show: 'all' });
    expect(listQuerySchema.parse({})).toMatchObject({ role: 'buyer' });
    expect(listQuerySchema.parse({ q: ' bot ' }).q).toBe('bot');
  });
});
