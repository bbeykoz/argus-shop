import { describe, expect, it } from 'vitest';
import { keyFacts } from './key-facts';

const attribute = (key: string, type = 'SELECT', label: string | null = 'x') => ({
  key,
  type,
  label,
});
const keys = (root: string, attributes: readonly ReturnType<typeof attribute>[]) =>
  keyFacts(root, attributes).map((a) => a.key);

describe('keyFacts', () => {
  it('önce tablo sütunları; marka, seri ve model yok', () => {
    expect(
      keys(
        'vehicles',
        ['fuel', 'brand', 'km', 'gear', 'series', 'model', 'year', 'color', 'drive', 'hp'].map(
          (key) => attribute(key),
        ),
      ),
    ).toEqual(['year', 'km', 'color', 'fuel', 'gear', 'drive']);
  });

  it('satır yarım kalmaz: altı ya da üç, azsa hiç', () => {
    const some = (count: number) =>
      keys(
        'realEstate',
        Array.from({ length: count }, (_, i) => attribute(`a${i}`)),
      );
    expect(some(5)).toHaveLength(3);
    expect(some(2)).toHaveLength(0);
    expect(some(9)).toHaveLength(6);
  });

  it('metin alanı ve uzun değer kutucuğa girmez', () => {
    expect(
      keys('jobs', [
        attribute('a', 'TEXT'),
        attribute('b', 'SELECT', 'çok uzun bir seçenek adı, sığmaz'),
        attribute('c', 'NUMBER', null),
        attribute('d'),
        attribute('e'),
      ]),
    ).toEqual(['c', 'd', 'e']);
  });
});
