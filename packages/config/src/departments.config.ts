/**
 * Mağazalar araç çubuğunun bölümleri (giydirme d4, ADR-0102, trendyol düzeni). Bölüm kategori
 * değildir: var olan kategorileri gruplar; aynı kategori birden çok bölümde olabilir (saat hem
 * Kadın'da hem Saat & Aksesuar'da). Markette kapalı kategori kendiliğinden düşer.
 */
export const DEPARTMENT_IDS = [
  'women',
  'men',
  'kids',
  'home',
  'supermarket',
  'cosmetics',
  'shoesBags',
  'electronics',
  'accessories',
  'sports',
  'books',
] as const;
export type DepartmentId = (typeof DEPARTMENT_IDS)[number];

export interface DepartmentGroup {
  readonly id: string;
  /**
   * Başlığın kategorisi: ad ve bağlantı ondan gelir. Yoksa başlık metni çeviridedir
   * (`web.departments.groups.<id>`) ve bağlantısı yoktur.
   */
  readonly category?: string;
  /** Başlık metni kategoriden değil çeviriden gelir (kategori adı bu bölümde belirsizse). */
  readonly titled?: true;
  /** Seçenekler, sırayla. Verilmezse başlık kategorisinin alt kategorileri. */
  readonly options?: readonly string[];
}

export interface DepartmentConfig {
  readonly id: DepartmentId;
  readonly icon: string;
  /** Simgenin zemini; beyaz çizgiyle okunur (`category-look.config.test.ts`). */
  readonly tint: string;
  /** Kart fotoğrafının kategorisi; yoksa bölümün tamamı (Kadın'da krem değil giysi görünür). */
  readonly cover?: string;
  readonly groups: readonly DepartmentGroup[];
}

const under = (parent: string, ...names: string[]) => names.map((name) => `${parent}.${name}`);
const BAGS = 'fashion.bags.bags';
const ACCESSORIES = 'fashion.bags.accessories';
const ELECTRONICS = 'secondHand.electronics';
const HOME = 'secondHand.home';
const HOBBY = 'secondHand.hobby';
/** Türler ve genel "Oyuncak" (d4'ten önceki ilanların kategorisi). */
const TOYS = [
  ...under(`${HOBBY}.toyTypes`, 'educational', 'vehicles', 'dolls', 'plush', 'building'),
  `${HOBBY}.toys`,
];

export const DEPARTMENTS: readonly DepartmentConfig[] = [
  {
    id: 'women',
    icon: 'dress',
    tint: '#db2777',
    cover: 'fashion.women',
    groups: [
      {
        id: 'clothing',
        options: [
          'fashion.women.dresses.dresses',
          'fashion.women.tops.tshirts',
          'fashion.women.tops.shirts',
          'fashion.women.bottoms.jeans',
          'fashion.women.outerwear.denim',
          'fashion.women.tops.blouses',
          'fashion.women.tops.sweaters',
          'fashion.women.tops.cardigans',
          'fashion.women.tops.sweatshirts',
          'fashion.women.bottoms.trousers',
          'fashion.women.bottoms.skirts',
          'fashion.women.bottoms.shorts',
          'fashion.women.bottoms.leggings',
          'fashion.women.dresses.jumpsuits',
          'fashion.women.dresses.evening',
        ],
      },
      { id: 'outerwear', category: 'fashion.women.outerwear' },
      {
        id: 'shoes',
        category: 'fashion.shoes.women',
        options: under(
          'fashion.shoes.women',
          'heels',
          'sneakers',
          'casual',
          'flats',
          'sandals',
          'boots',
          'slippers',
        ),
      },
      {
        id: 'bags',
        category: BAGS,
        options: under(BAGS, 'shoulder', 'handbags', 'crossbody', 'backpacks', 'wallets'),
      },
      {
        id: 'accessories',
        category: ACCESSORIES,
        options: under(ACCESSORIES, 'jewelry', 'watches', 'sunglasses', 'scarves', 'hair', 'belts'),
      },
      { id: 'underwear', category: 'fashion.women.underwear' },
      { id: 'sportswear', category: 'fashion.women.sportswear' },
      {
        id: 'beauty',
        category: 'cosmetics',
        options: [
          'cosmetics.fragrance.women',
          'cosmetics.makeup.eyes',
          'cosmetics.skincare',
          'cosmetics.hair',
          'cosmetics.makeup',
        ],
      },
    ],
  },
  {
    id: 'men',
    icon: 'suit',
    tint: '#2563eb',
    cover: 'fashion.men',
    groups: [
      {
        id: 'clothing',
        options: [
          'fashion.men.tops.tshirts',
          'fashion.men.tops.shirts',
          'fashion.men.bottoms.jeans',
          'fashion.men.bottoms.trousers',
          'fashion.men.tops.sweatshirts',
          'fashion.men.tops.polos',
          'fashion.men.tops.sweaters',
          'fashion.men.tops.cardigans',
          'fashion.men.bottoms.shorts',
        ],
      },
      { id: 'outerwear', category: 'fashion.men.outerwear' },
      { id: 'shoes', category: 'fashion.shoes.men' },
      {
        id: 'bags',
        category: BAGS,
        options: under(BAGS, 'backpacks', 'laptop', 'wallets', 'suitcases'),
      },
      {
        id: 'accessories',
        category: ACCESSORIES,
        options: under(ACCESSORIES, 'watches', 'sunglasses', 'belts', 'ties', 'hats', 'gloves'),
      },
      { id: 'underwear', category: 'fashion.men.underwear' },
      { id: 'sportswear', category: 'fashion.men.sportswear' },
      {
        id: 'grooming',
        options: [
          'cosmetics.fragrance.men',
          'cosmetics.shaving',
          'cosmetics.shaving.beard',
          `${ELECTRONICS}.personalCare.shavers`,
          'cosmetics.fragrance.deodorant',
        ],
      },
    ],
  },
  {
    id: 'kids',
    icon: 'stroller',
    tint: '#b45309',
    groups: [
      { id: 'baby', category: 'fashion.kids.baby' },
      { id: 'girls', category: 'fashion.kids.girls' },
      { id: 'boys', category: 'fashion.kids.boys' },
      { id: 'babyCare', category: 'supermarket.babyCare' },
      { id: 'toys', category: `${HOBBY}.toyTypes`, options: TOYS },
      { id: 'feeding', category: 'fashion.kids.feeding' },
      { id: 'nursery', category: 'fashion.kids.nursery' },
      {
        id: 'school',
        options: [`${BAGS}.school`, ...under(HOBBY, 'stationery.school', 'bookTypes.children')],
      },
    ],
  },
  {
    id: 'home',
    icon: 'sofa',
    tint: '#15803d',
    groups: [
      { id: 'tableware', category: `${HOME}.tableware` },
      { id: 'textiles', category: `${HOME}.textiles` },
      { id: 'furniture', options: under(HOME, 'furniture', 'decor', 'kitchen', 'garden') },
      { id: 'lighting', category: `${HOME}.lighting` },
      { id: 'household', category: `${HOME}.household` },
      { id: 'smallAppliances', category: `${ELECTRONICS}.smallAppliances` },
      { id: 'diy', category: `${HOME}.diy` },
      { id: 'auto', options: ['parts'] },
    ],
  },
  {
    id: 'supermarket',
    icon: 'basket',
    tint: '#dc2626',
    groups: [
      { id: 'cleaning', category: 'supermarket.cleaning' },
      { id: 'food', category: 'supermarket.food' },
      { id: 'snacks', category: 'supermarket.snacks' },
      { id: 'drinks', category: 'supermarket.drinks' },
      { id: 'personalCare', category: 'cosmetics.personalCare' },
      { id: 'babyCare', category: 'supermarket.babyCare' },
      { id: 'pets', category: 'supermarket.pets' },
    ],
  },
  {
    id: 'cosmetics',
    icon: 'sparkles',
    tint: '#be123c',
    groups: [
      { id: 'makeup', category: 'cosmetics.makeup' },
      { id: 'skincare', category: 'cosmetics.skincare' },
      { id: 'fragrance', category: 'cosmetics.fragrance' },
      { id: 'hair', category: 'cosmetics.hair' },
      { id: 'personalCare', category: 'cosmetics.personalCare' },
      { id: 'shaving', category: 'cosmetics.shaving' },
      { id: 'devices', category: `${ELECTRONICS}.personalCare` },
    ],
  },
  {
    id: 'shoesBags',
    icon: 'heel',
    tint: '#7c3aed',
    groups: [
      { id: 'womenShoes', category: 'fashion.shoes.women' },
      { id: 'menShoes', category: 'fashion.shoes.men' },
      { id: 'kidsShoes', options: ['fashion.kids.girls.shoes', 'fashion.kids.boys.shoes'] },
      { id: 'bags', category: BAGS },
    ],
  },
  {
    id: 'electronics',
    icon: 'monitor',
    tint: '#0369a1',
    groups: [
      {
        id: 'phones',
        options: [
          ...under(ELECTRONICS, 'phones', 'wearables'),
          ...under(`${ELECTRONICS}.accessories`, 'cases', 'chargers', 'powerbanks'),
        ],
      },
      {
        id: 'computers',
        options: [
          ...under(ELECTRONICS, 'computers', 'tablets', 'monitors', 'printers'),
          ...under(`${ELECTRONICS}.accessories`, 'input', 'storage'),
        ],
      },
      { id: 'tvAudio', options: under(ELECTRONICS, 'tv', 'audio', 'cameras') },
      { id: 'gaming', options: under(ELECTRONICS, 'consoles', 'gaming') },
      { id: 'smallAppliances', category: `${ELECTRONICS}.smallAppliances` },
      { id: 'largeAppliances', options: [`${HOME}.appliances`] },
      { id: 'climate', category: `${ELECTRONICS}.climate` },
      { id: 'devices', category: `${ELECTRONICS}.personalCare` },
    ],
  },
  {
    id: 'accessories',
    icon: 'watch',
    tint: '#0f766e',
    groups: [
      { id: 'watches', options: [`${ACCESSORIES}.watches`, `${ELECTRONICS}.wearables`] },
      { id: 'jewelry', options: under(ACCESSORIES, 'jewelry', 'hair') },
      { id: 'eyewear', options: [`${ACCESSORIES}.sunglasses`] },
      {
        id: 'accessories',
        options: under(ACCESSORIES, 'belts', 'scarves', 'hats', 'gloves', 'ties'),
      },
      { id: 'wallets', options: under(BAGS, 'wallets', 'handbags', 'suitcases') },
    ],
  },
  {
    id: 'sports',
    icon: 'ball',
    tint: '#c2410c',
    groups: [
      {
        id: 'womenSport',
        category: 'fashion.women.sportswear',
        titled: true,
        options: [
          ...under('fashion.women.sportswear', 'tops', 'tracksuits', 'swimwear'),
          'fashion.women.bottoms.leggings',
          'fashion.shoes.women.sneakers',
        ],
      },
      {
        id: 'menSport',
        category: 'fashion.men.sportswear',
        titled: true,
        options: [
          ...under('fashion.men.sportswear', 'tops', 'tracksuits', 'swimwear'),
          'fashion.shoes.men.sneakers',
        ],
      },
      { id: 'fitness', category: `${HOBBY}.fitness` },
      { id: 'camping', category: `${HOBBY}.camping` },
      { id: 'ballSports', category: `${HOBBY}.ballSports` },
      { id: 'bikes', options: under(HOBBY, 'bikes', 'sports') },
    ],
  },
  {
    id: 'books',
    icon: 'book',
    tint: '#4f46e5',
    groups: [
      {
        id: 'books',
        category: `${HOBBY}.bookTypes`,
        options: [
          ...under(`${HOBBY}.bookTypes`, 'fiction', 'children', 'exam', 'comics', 'foreign'),
          `${HOBBY}.books`,
        ],
      },
      { id: 'stationery', category: `${HOBBY}.stationery` },
      { id: 'art', category: `${HOBBY}.art` },
      {
        id: 'gifts',
        options: under(HOBBY, 'gifts', 'party', 'boardGames', 'collectibles', 'instruments'),
      },
      { id: 'toys', category: `${HOBBY}.toyTypes`, options: TOYS },
    ],
  },
];

export function isDepartmentId(value: string | undefined): value is DepartmentId {
  return (DEPARTMENT_IDS as readonly string[]).includes(value ?? '');
}

interface TreeNode<T> {
  readonly key: string;
  readonly children: readonly T[];
}

export interface ResolvedGroup<T> {
  readonly id: string;
  readonly category: T | null;
  /** Başlık çeviriden (`web.departments.groups.<id>`); değilse kategorinin adı. */
  readonly titled: boolean;
  readonly options: readonly T[];
}

export interface ResolvedDepartment<T> {
  readonly id: DepartmentId;
  readonly icon: string;
  readonly tint: string;
  /** Kart fotoğrafının kategorisi; `null`: bölümün tamamı. */
  readonly cover: T | null;
  readonly groups: readonly ResolvedGroup<T>[];
}

/** Bölümler, marketin görünür ağacına göre; bulunmayan kategori, boş grup ve boş bölüm çıkmaz. */
export function resolveDepartments<T extends TreeNode<T>>(
  tree: readonly T[],
): ResolvedDepartment<T>[] {
  const byKey = new Map<string, T>();
  const walk = (nodes: readonly T[]) => {
    for (const node of nodes) {
      byKey.set(node.key, node);
      walk(node.children);
    }
  };
  walk(tree);

  return DEPARTMENTS.flatMap(({ id, icon, tint, cover, groups }) => {
    const resolved = groups.flatMap((group): ResolvedGroup<T>[] => {
      const category = (group.category && byKey.get(group.category)) || null;
      const options = group.options
        ? group.options.flatMap((key) => byKey.get(key) ?? [])
        : category
          ? category.children.length > 0
            ? category.children
            : [category]
          : [];
      return options.length > 0
        ? [{ id: group.id, category, titled: group.titled === true || !group.category, options }]
        : [];
    });
    const photos = (cover && byKey.get(cover)) || null;
    return resolved.length > 0 ? [{ id, icon, tint, cover: photos, groups: resolved }] : [];
  });
}
