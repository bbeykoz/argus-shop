import { LOCALES } from '@argus/types';
import { describe, expect, it } from 'vitest';
import { LOCALIZED_PATHS } from './paths.config.js';
import {
  isStoreOnlyCategoryKey,
  withoutStoreOnly,
  WORLD_COOKIE,
  WORLD_IDS,
  WORLDS,
  worldById,
  worldCookie,
  worldFromCookie,
  worldFromAnySlug,
  worldFromSlug,
  worldOfCategoryKey,
  STORE_SHELF_EXCLUDED_ROOTS,
} from './worlds.config.js';

/** Katalog tohumundaki kök kategori anahtarları (apps/api/src/catalog/seed/catalog.data.ts). */
const CATALOG_ROOTS = [
  'vehicles',
  'realEstate',
  'secondHand',
  'fashion',
  'parts',
  'machinery',
  'services',
  'animals',
  'lessons',
  'jobs',
  'digital',
  'cosmetics',
  'supermarket',
];

describe('WORLDS', () => {
  it('dört dünya, sabit sırayla', () => {
    expect(WORLDS.map((w) => w.id)).toEqual([...WORLD_IDS]);
    expect(WORLD_IDS).toEqual(['classifieds', 'secondhand', 'stores', 'games']);
  });

  it('vasıta ve emlak dünyası sahibinden düzeninde', () => {
    expect(worldById('classifieds')).toMatchObject({
      rootKeys: [
        'vehicles',
        'realEstate',
        'parts',
        'machinery',
        'services',
        'lessons',
        'jobs',
        'animals',
      ],
      storesOnly: false,
      template: 'table',
      theme: 'light',
      stripRoot: 'vehicles',
      slugs: { tr: 'vasita-emlak', bg: 'avtomobili-imoti', en: 'vehicles-property' },
    });
  });

  it('mağaza raflarında ev, araç ve hizmet yok; ürün satılan kökler kalır', () => {
    for (const key of ['digital', 'vehicles', 'realEstate', 'services', 'jobs', 'animals']) {
      expect(STORE_SHELF_EXCLUDED_ROOTS).toContain(key);
    }
    for (const key of ['parts', 'fashion', 'secondHand', 'cosmetics', 'supermarket']) {
      expect(STORE_SHELF_EXCLUDED_ROOTS).not.toContain(key);
    }
  });

  it('ikinci el, mağazalar ve oyun dünyaları', () => {
    expect(worldById('secondhand')).toMatchObject({
      // Moda önde: şerit dolap gibi Kadın ile başlar (giydirme c2).
      rootKeys: ['fashion', 'secondHand'],
      template: 'grid',
      stripRoot: 'secondHand',
      slugs: { tr: 'ikinci-el', bg: 'vtora-raka', en: 'second-hand' },
    });
    expect(worldById('stores')).toMatchObject({
      rootKeys: ['cosmetics', 'supermarket'],
      storesOnly: true,
      excludedRootKeys: ['digital'],
      template: 'store',
      stripRoot: null,
      slugs: { tr: 'magazalar', bg: 'magazini', en: 'stores' },
    });
    expect(worldById('games')).toMatchObject({
      rootKeys: ['digital'],
      template: 'game',
      theme: 'dark',
      stripRoot: 'digital',
      slugs: { tr: 'oyun', bg: 'igri', en: 'games' },
    });
  });

  it('her kök kategori tam olarak bir dünyada', () => {
    const keys = WORLDS.flatMap((w) => w.rootKeys);
    expect(new Set(keys).size).toBe(keys.length);
    expect([...keys].sort()).toEqual([...CATALOG_ROOTS].sort());
  });

  it('slug her dilde ASCII, küçük harfli ve benzersiz', () => {
    for (const locale of LOCALES) {
      const slugs = WORLDS.map((w) => w.slugs[locale]);
      expect(new Set(slugs).size).toBe(slugs.length);
      for (const slug of slugs) expect(slug).toMatch(/^[a-z0-9-]+$/);
    }
  });

  it('dünya sayfası üç dilde yerelleştirilmiş', () => {
    expect(LOCALIZED_PATHS.world).toEqual({
      tr: '/kesfet/[world]',
      bg: '/razgledai/[world]',
      en: '/explore/[world]',
    });
  });
});

describe('çözümleme', () => {
  it('slug dile göre çözülür', () => {
    expect(worldFromSlug('igri', 'bg')?.id).toBe('games');
    expect(worldFromSlug('oyun', 'tr')?.id).toBe('games');
    expect(worldFromSlug('igri', 'tr')).toBeNull();
    expect(worldFromSlug('', 'en')).toBeNull();
  });

  it('başka dilin slug değeri de bulunur (dil değiştirince yönlendirme için)', () => {
    expect(worldFromAnySlug('oyun')?.id).toBe('games');
    expect(worldFromAnySlug('igri')?.id).toBe('games');
    expect(worldFromAnySlug('second-hand')?.id).toBe('secondhand');
    expect(worldFromAnySlug('yok')).toBeNull();
    expect(worldFromAnySlug('')).toBeNull();
  });

  it('kategori anahtarından dünya', () => {
    expect(worldOfCategoryKey('vehicles.cars')).toBe('classifieds');
    expect(worldOfCategoryKey('realEstate')).toBe('classifieds');
    expect(worldOfCategoryKey('digital.epin')).toBe('games');
    expect(worldOfCategoryKey('fashion.women')).toBe('secondhand');
    expect(worldOfCategoryKey('vehiclesX.cars')).toBeNull();
    expect(worldOfCategoryKey('nope')).toBeNull();
  });

  it('bozuk ya da eski çerez yok sayılır', () => {
    expect(worldFromCookie('games')?.id).toBe('games');
    expect(worldFromCookie('x')).toBeNull();
    expect(worldFromCookie('constructor')).toBeNull();
    expect(worldFromCookie(undefined)).toBeNull();
    expect(worldById('toString')).toBeNull();
  });

  it('çerez bir yıl, site geneli', () => {
    expect(WORLD_COOKIE).toBe('argus_world');
    expect(worldCookie('games')).toBe('argus_world=games; Path=/; Max-Age=31536000; SameSite=Lax');
  });
});

describe('yalnızca mağaza kategorileri (giydirme d4)', () => {
  it('kök, alt kategori ve iç giyim; benzer adlı anahtar değil', () => {
    expect(isStoreOnlyCategoryKey('cosmetics')).toBe(true);
    expect(isStoreOnlyCategoryKey('supermarket.food.pantry')).toBe(true);
    expect(isStoreOnlyCategoryKey('fashion.women.underwear.bras')).toBe(true);
    expect(isStoreOnlyCategoryKey('fashion.women')).toBe(false);
    expect(isStoreOnlyCategoryKey('cosmeticsX')).toBe(false);
    expect(worldOfCategoryKey('cosmetics.makeup')).toBe('stores');
  });

  it('ağaçtan çıkarılır; yalnızca onlardan oluşan üst kategori de kalmaz', () => {
    const node = (key: string, children: { key: string; children: never[] }[] = []) => ({
      key,
      children,
    });
    const tree = [
      node('cosmetics', [node('cosmetics.makeup') as never]),
      node('fashion.women', [
        node('fashion.women.tops') as never,
        node('fashion.women.underwear') as never,
      ]),
      node('x', [node('fashion.men.underwear') as never]),
      node('parts'),
    ];
    expect(withoutStoreOnly(tree)).toEqual([
      node('fashion.women', [node('fashion.women.tops') as never]),
      node('parts'),
    ]);
  });
});
