import sharp from 'sharp';
import { describe, expect, it, vi } from 'vitest';
import { MemoryStorage } from '../../test/memory-storage.js';
import type { Database } from '../infra/database-router.js';
import { DEMO_SELLERS } from './demo-content.js';
import { coverSvg, logoSvg, STORE_BRANDS, writeStoreBrands } from './demo-stores.js';

function setup(stores: { userId: string; logoKey: string | null; coverKey: string | null }[]) {
  const update = vi.fn().mockResolvedValue({});
  const db = {
    store: { findMany: vi.fn().mockResolvedValue(stores), update },
  } as unknown as Pick<Database, 'store'>;
  return { db, update, storage: new MemoryStorage() };
}

describe('örnek mağaza görselleri', () => {
  it('her örnek mağazanın kendi logosu vardır ve çizilir', async () => {
    const handles = DEMO_SELLERS.filter((seller) => seller.store).map((seller) => seller.handle);
    expect(Object.keys(STORE_BRANDS).sort()).toEqual([...handles].sort());
    for (const brand of Object.values(STORE_BRANDS)) {
      const logo = await sharp(Buffer.from(logoSvg(brand))).metadata();
      expect([logo.width, logo.height]).toEqual([320, 320]);
      const cover = await sharp(Buffer.from(coverSvg(brand))).metadata();
      expect([cover.width, cover.height]).toEqual([1600, 480]);
    }
  });

  it('eksik görselleri tamamlar, var olana dokunmaz', async () => {
    const { db, update, storage } = setup([
      { userId: 'u1', logoKey: null, coverKey: null },
      { userId: 'u2', logoKey: 'stores/tr/u2/logo-kendi.webp', coverKey: null },
    ]);
    const owners = [
      { id: 'u1', handle: 'volt' },
      { id: 'u2', handle: 'deneme' },
    ];
    await expect(writeStoreBrands(db, storage, 'TR', owners)).resolves.toBe(2);
    expect(update.mock.calls.map(([args]) => args)).toEqual([
      {
        where: { userId: 'u1' },
        data: {
          logoKey: 'stores/tr/u1/logo-demo.webp',
          coverKey: 'stores/tr/u1/cover-demo.webp',
        },
      },
      { where: { userId: 'u2' }, data: { coverKey: 'stores/tr/u2/cover-demo.webp' } },
    ]);
    expect([...storage.objects.keys()]).toEqual([
      'stores/tr/u1/logo-demo.webp',
      'stores/tr/u1/cover-demo.webp',
      'stores/tr/u2/cover-demo.webp',
    ]);
  });
});
