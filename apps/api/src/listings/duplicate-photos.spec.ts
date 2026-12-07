import type { DatabaseRouter } from '../infra/database-router.js';
import { DuplicatePhotoFinder, comparableHash, popcount } from './duplicate-photos.js';

describe('kopya fotoğraf', () => {
  it('popcount ve karşılaştırılabilir özet', () => {
    expect(popcount('0000000000000000')).toBe(0);
    expect(popcount('ffffffffffffffff')).toBe(64);
    expect(popcount('0f0f0f0f0f0f0f0f')).toBe(32);
    expect(comparableHash('0f0f0f0f0f0f0f0f')).toBe(true);
    // Düz renkli görseller (neredeyse hepsi 0 veya 1) ve bozuk değerler karşılaştırılmaz.
    expect(comparableHash('0000000000000001')).toBe(false);
    expect(comparableHash('fffffffffffffffe')).toBe(false);
    expect(comparableHash('xyz')).toBe(false);
    expect(comparableHash(null)).toBe(false);
  });

  it('sorgu: satıcının kendi ilanları ve fotoğrafın kendisi hariç, Hamming uzaklığıyla', async () => {
    const queryRaw = vi.fn(async () => [{ listingId: 'a' }, { listingId: 'b' }]);
    const finder = new DuplicatePhotoFinder({
      db: () => ({ $queryRaw: queryRaw }),
    } as unknown as DatabaseRouter);
    const photo = { id: 'p1', dHash: '0f0f0f0f0f0f0f0f' };
    expect(await finder.find('TR', photo, 'seller')).toEqual(['a', 'b']);
    const [strings, ...values] = queryRaw.mock.calls[0] as unknown as [string[], ...unknown[]];
    expect(strings.join('?')).toMatch(/bit_count/);
    expect(values).toEqual(['p1', 'seller', '0f0f0f0f0f0f0f0f', 4, 5]);

    queryRaw.mockClear();
    expect(await finder.find('TR', { id: 'p2', dHash: '0000000000000000' }, 'seller')).toEqual([]);
    expect(queryRaw).not.toHaveBeenCalled();
  });
});
