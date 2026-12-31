import type { Locale } from '@argus/types';

/**
 * Sitenin dört "dünyası" (giydirme a, ADR-0094): ziyaretçi ana sayfada seçer; her dünyanın kök
 * kategorileri, liste şablonu ve teması buradan okunur. Kategori görünürlüğü yine market
 * ayarındadır: markette kapalı kök kategori dünyada da görünmez.
 */
export const WORLD_IDS = ['classifieds', 'secondhand', 'stores', 'games'] as const;
export type WorldId = (typeof WORLD_IDS)[number];

export interface WorldConfig {
  readonly id: WorldId;
  /** Kök kategori anahtarları, gösterim sırasıyla. */
  readonly rootKeys: readonly string[];
  /** Kategoriden bağımsız: yalnızca etkin mağazaların ilanları. */
  readonly storesOnly: boolean;
  /** Bu dünyada gösterilmeyen kökler: mağaza ürünü de olsa kendi dünyasında kalır. */
  readonly excludedRootKeys?: readonly string[];
  readonly template: 'table' | 'grid' | 'store' | 'game';
  readonly theme: 'light' | 'dark';
  /** Seçim panelindeki kayan kapakların kök kategorisi (`null`: mağaza ilanları). */
  readonly stripRoot: string | null;
  /** Dünya sayfasının adres parçası; Bulgarca resmî transliterasyonla. */
  readonly slugs: Readonly<Record<Locale, string>>;
  /** Seçim paneli ve baloncuk tonu. */
  readonly tint: string;
}

export const WORLDS: readonly WorldConfig[] = [
  {
    id: 'classifieds',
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
    tint: '#f97316',
  },
  {
    id: 'secondhand',
    rootKeys: ['fashion', 'secondHand'],
    storesOnly: false,
    template: 'grid',
    theme: 'light',
    stripRoot: 'secondHand',
    slugs: { tr: 'ikinci-el', bg: 'vtora-raka', en: 'second-hand' },
    tint: '#10b981',
  },
  {
    id: 'stores',
    // Yalnızca mağazaların ilan verdiği kökler (`STORE_ONLY_CATEGORIES`); dünya bunlarla sınırlı
    // değildir: her kategorinin mağaza ürünü burada görünür.
    rootKeys: ['cosmetics', 'supermarket'],
    storesOnly: true,
    // Oyun ve e-pin ayrı dünyadır (proje sahibinin kararı, 25.12.2026).
    excludedRootKeys: ['digital'],
    template: 'store',
    theme: 'light',
    stripRoot: null,
    slugs: { tr: 'magazalar', bg: 'magazini', en: 'stores' },
    tint: '#3b82f6',
  },
  {
    id: 'games',
    rootKeys: ['digital'],
    storesOnly: false,
    template: 'game',
    theme: 'dark',
    stripRoot: 'digital',
    slugs: { tr: 'oyun', bg: 'igri', en: 'games' },
    tint: '#8b5cf6',
  },
];

/**
 * Ana sayfa aramasına tıklanınca önerilen kategoriler, gösterim sırasıyla (ADR-0110). Markette
 * kapalı ya da ilansız kategori atlanır, sıradaki onun yerini alır.
 */
export const SEARCH_START_TOPICS: readonly string[] = [
  'vehicles.cars',
  'realEstate.housing',
  'secondHand.electronics.phones',
  'digital.epin',
  'fashion',
  'secondHand',
  'jobs',
];

/**
 * Ana sayfadaki "Popüler kategoriler" (göze çarpanlar 1), gösterim sırasıyla: şeritte kökler vardır,
 * burada doğrudan aranan alt kategoriler. Markette kapalı olanın yerini sıradaki alır.
 */
export const HOME_TOPICS: readonly string[] = [
  'vehicles.cars',
  'realEstate.housing.sale',
  'secondHand.electronics.phones',
  'fashion.women',
  'digital.epin',
  'secondHand.home.furniture',
  'fashion.shoes',
  'realEstate.housing.rent',
  'vehicles.motorcycles',
  'secondHand.hobby.bikes',
  'jobs',
  'services',
];

/**
 * Haftanın fırsatlarına girmeyen kökler (ADR-0131): iş ilanında tutar maaştır, düşmesi fırsat
 * değildir; hayvan ucuzluğuyla öne çıkarılmaz.
 */
export const DEALS_EXCLUDED_ROOTS: readonly string[] = ['jobs', 'animals'];

/** Mağazalar dünyasında gösterilmeyen kök kategoriler. */
export const STORES_EXCLUDED_ROOTS: readonly string[] =
  WORLDS.find((world) => world.storesOnly)?.excludedRootKeys ?? [];

/**
 * Mağazaların ürün sıralarına ve sayımlarına girmeyen kökler (göze çarpanlar 6): kargoyla satılmayan
 * ev, araç, iş makinesi, hizmet, ders, iş ve hayvan ilanları. Galeri ve emlakçı mağaza olarak öne
 * çıkmaya devam eder; ilanları kendi sayfasında, kategorisinde ve adıyla aramada görünür. Yedek
 * parça sepete eklenen bir üründür, kalır.
 */
export const STORE_SHELF_EXCLUDED_ROOTS: readonly string[] = [
  ...STORES_EXCLUDED_ROOTS,
  ...WORLDS.find((world) => world.id === 'classifieds')!.rootKeys.filter((key) => key !== 'parts'),
];

/**
 * Yalnızca etkin mağazası olan satıcının ilan verdiği kategoriler (giydirme d4, ADR-0102):
 * mağazalar dünyasının kendi kökleri ve hijyen nedeniyle iç giyim. İkinci El'de yoktur.
 */
export const STORE_ONLY_CATEGORIES: readonly string[] = [
  ...WORLDS.filter((world) => world.storesOnly).flatMap((world) => world.rootKeys),
  'fashion.women.underwear',
  'fashion.men.underwear',
];

export function isStoreOnlyCategoryKey(key: string): boolean {
  return STORE_ONLY_CATEGORIES.some((own) => key === own || key.startsWith(`${own}.`));
}

/** Mağazasız satıcının ve İkinci El'in gördüğü ağaç: boş kalan üst kategori de çıkar. */
export function withoutStoreOnly<
  T extends { readonly key: string; readonly children: readonly T[] },
>(tree: readonly T[]): T[] {
  return tree.flatMap((node) => {
    if (isStoreOnlyCategoryKey(node.key)) return [];
    const children = withoutStoreOnly(node.children);
    if (
      children.length === node.children.length &&
      children.every((c, i) => c === node.children[i])
    )
      return [node];
    return children.length > 0 ? [{ ...node, children }] : [];
  });
}

export function worldById(id: string): WorldConfig | null {
  return WORLDS.find((w) => w.id === id) ?? null;
}

export function worldFromSlug(slug: string, locale: Locale): WorldConfig | null {
  return WORLDS.find((w) => w.slugs[locale] === slug) ?? null;
}

/**
 * Herhangi bir dildeki slug'ın dünyası. Dil değiştirilince adres eski dilin slug'ıyla gelir;
 * sayfa bununla doğru dile yönlendirir.
 */
export function worldFromAnySlug(slug: string): WorldConfig | null {
  if (!slug) return null;
  return WORLDS.find((w) => Object.values(w.slugs).includes(slug)) ?? null;
}

/** Kategori anahtarının (ör. `vehicles.cars`) dünyası; mağaza dünyası kategoriye bağlı değildir. */
export function worldOfCategoryKey(key: string): WorldId | null {
  const root = key.split('.')[0]!;
  return WORLDS.find((w) => w.rootKeys.includes(root))?.id ?? null;
}

/** Dünya tercihi çerezi: işlevsel tercih, gizli bilgi değildir (tema çerezi gibi). */
export const WORLD_COOKIE = 'argus_world';

export function worldFromCookie(value: string | undefined): WorldConfig | null {
  return value ? worldById(value) : null;
}

export function worldCookie(id: WorldId): string {
  return `${WORLD_COOKIE}=${id}; Path=/; Max-Age=31536000; SameSite=Lax`;
}
