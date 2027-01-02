import type { Market } from '@argus/types';
import { buildDocument, type ListingDocument } from '../search/search-document.js';
import type { BenchAttribute, BenchCategory, BenchCorpus } from './bench-corpus.js';

/** Tekrarlanabilir sözde rastgele sayı (mulberry32): aynı tohum aynı derlemi üretir. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/**
 * Kategori ağırlıkları: gerçek pazar yerlerindeki gibi araç ve konut ilanları çoğunlukta.
 * Listede olmayan yaprak kategorinin ağırlığı 1.
 */
export const CATEGORY_WEIGHTS: Readonly<Record<string, number>> = {
  'vehicles.cars': 40,
  'realEstate.housing.rent': 15,
  'realEstate.housing.sale': 15,
  'realEstate.commercial.rent': 3,
  'realEstate.commercial.sale': 3,
  'realEstate.land.sale': 4,
  'secondHand.electronics.phones': 8,
};

/** İlan başlığına giren alanlar. */
const TITLE_KEYS: ReadonlySet<string> = new Set(['brand', 'series', 'model', 'rooms', 'game']);

/** Alan sınırlarından dar, gerçeğe yakın aralıklar (2.000 beygirlik araç üretilmesin). */
const REALISTIC: Readonly<Record<string, readonly [number, number]>> = {
  powerHp: [55, 420],
  engineCc: [900, 4_000],
  seats: [2, 9],
  area: [30, 5_000],
  buildingAge: [0, 45],
  floorCount: [1, 20],
  unitCount: [2, 120],
  roomCount: [8, 250],
  stayNights: [7, 28],
};

/** Emlakta metrekare başına fiyat (tam birim): harita ve m² fiyatı gerçek pazar gibi görünsün. */
const PRICE_PER_AREA: Readonly<Record<'sale' | 'rent', readonly [number, number]>> = {
  sale: [5_000, 100_000],
  rent: [100, 900],
};

/** İlanların beşte dördü bu markalardan: 170 markaya eşit dağılım gerçek pazara benzemez. */
const POPULAR_BRANDS: ReadonlySet<string> = new Set([
  'audi',
  'bmw',
  'citroen',
  'dacia',
  'fiat',
  'ford',
  'honda',
  'hyundai',
  'kia',
  'mercedes-benz',
  'nissan',
  'opel',
  'peugeot',
  'renault',
  'seat',
  'skoda',
  'toyota',
  'volkswagen',
  'volvo',
]);

const WORDS = [
  'temiz',
  'bakımlı',
  'acil',
  'sahibinden',
  'az kullanılmış',
  'garantili',
  'orijinal',
  'fırsat',
  'yeni gibi',
  'masrafsız',
  'chisto',
  'запазен',
  'спешно',
  'excellent',
];

const DIGITAL = 'digital.';
const DIGITAL_WORDS = [
  'anında teslim',
  'hızlı teslim',
  'uygun fiyat',
  'güvenilir satıcı',
  'yeni sezon',
  'indirimli',
  'моментална доставка',
  'изгодно',
  'instant delivery',
];
/** Katalogda çok aranan oyunlar başta sıralıdır; ilanların çoğu onlardadır. */
const POPULAR_GAMES = 12;

const ID_PREFIX = 'b0000000-0000-7000-8000-';

/** Sentetik ilan kimliği: sabit önek ve sıra numarası (UUID biçiminde). */
export const benchId = (n: number) => `${ID_PREFIX}${n.toString(16).padStart(12, '0')}`;

/** Sentetik ilanın veritabanı satırı (tohum aracı, Faz 9g). */
export type BenchListing = Parameters<typeof buildDocument>[0]['listing'];

export interface Generator {
  next(n: number): ListingDocument;
  /** Aynı çekilişin ilan satırı (arama belgesi kurulmaz). */
  listing(n: number): BenchListing;
}

/**
 * Derlemden sentetik arama belgeleri. Belge gerçek dizinleme yolundan (`buildDocument`) geçer:
 * alan şeması, seçenek etiketleri ve adres zinciri canlı ilanlardaki gibi yazılır.
 */
export function createGenerator(
  corpus: BenchCorpus,
  market: Market,
  currency: string,
  options: {
    readonly seed: number;
    readonly now: Date;
    readonly days: number;
    /** Satıcı kimlikleri; verilmezse 50 bin sentetik kimlik (yalnızca arama ölçümü). */
    readonly sellers?: readonly string[];
  },
): Generator {
  const random = seededRandom(options.seed);
  const pickIndex = (length: number) => Math.floor(random() * length);
  const pick = <T>(items: readonly T[]): T => items[pickIndex(items.length)]!;
  const weighted = corpus.categories.flatMap((category) =>
    Array.from<BenchCategory>({ length: CATEGORY_WEIGHTS[category.key] ?? 1 }).fill(category),
  );
  if (weighted.length === 0 || corpus.places.length === 0) {
    throw new Error(`${market}: katalog veya adres verisi yok (önce seed).`);
  }
  const sellers =
    options.sellers ?? Array.from({ length: 50_000 }, (_, i) => benchId(10_000_000 + i));

  const valueFor = (
    attribute: BenchAttribute,
    chosen: ReadonlyMap<string, string>,
  ): string | number | boolean | string[] | undefined => {
    // Seçimli olmayan bağımlı alan (skinin aşınma değeri) rastgele yazılmaz: üstüne uymalıdır.
    if (attribute.dependsOn && attribute.type !== 'SELECT') return undefined;
    switch (attribute.type) {
      case 'NUMBER': {
        const [low, high] = REALISTIC[attribute.key] ?? [];
        const min = Math.max(attribute.min ?? 0, low ?? Number.NEGATIVE_INFINITY);
        const max = Math.min(attribute.max ?? 1000, high ?? min + 500_000);
        return Math.round(min + random() * (max - min));
      }
      case 'BOOLEAN':
        return random() < 0.3;
      case 'SELECT':
      case 'MULTISELECT': {
        let candidates = attribute.options;
        if (attribute.dependsOn) {
          const parent = chosen.get(attribute.dependsOn);
          candidates = candidates.filter((o) => o.parentId === parent);
        }
        if (attribute.key === 'brand' && random() < 0.8) {
          const popular = candidates.filter((o) => POPULAR_BRANDS.has(o.value));
          if (popular.length > 0) candidates = popular;
        }
        if (attribute.key === 'game' && random() < 0.7) {
          candidates = candidates.slice(0, POPULAR_GAMES);
        }
        if (candidates.length === 0) return undefined;
        return attribute.type === 'SELECT' ? pick(candidates).value : [pick(candidates).value];
      }
      case 'TEXT':
        return pick(WORDS);
      default:
        return undefined;
    }
  };

  /**
   * Fiyat (tam birim): emlakta alana göre; diğerlerinde log-düzgün, dijitalde 10 ile 5.000,
   * kalanında 10 ile 10 milyon arası.
   */
  const priceFor = (category: BenchCategory, area: unknown): number => {
    if (category.key.startsWith(DIGITAL)) return Math.round(10 * 500 ** random());
    if (!category.key.startsWith('realEstate.') || typeof area !== 'number') {
      return Math.round(10 ** (1 + random() * 6));
    }
    const [low, high] = PRICE_PER_AREA[category.key.endsWith('.rent') ? 'rent' : 'sale'];
    return Math.round(area * (low + random() * (high - low)));
  };

  const draw = (n: number) => {
    const category = pick(weighted);
    const place = pick(corpus.places);
    const values: Record<string, unknown> = {};
    const chosenOption = new Map<string, string>();
    const titleParts: string[] = [];
    for (const attribute of category.attributes) {
      if (attribute.type === 'DATE') continue;
      const value = valueFor(attribute, chosenOption);
      if (value === undefined) continue;
      values[attribute.key] = value;
      if (typeof value === 'string' && attribute.options.length > 0) {
        const option = attribute.options.find((o) => o.value === value);
        if (option) {
          chosenOption.set(attribute.key, option.id);
          if (TITLE_KEYS.has(attribute.key)) {
            titleParts.push(option.labels[0] ?? value);
          }
        }
      }
    }
    const name = category.ownNames[0] ?? category.key;
    const words = category.key.startsWith(DIGITAL) ? DIGITAL_WORDS : WORDS;
    const title = [...titleParts, name, pick(words)].join(' ').slice(0, 100);
    const published = new Date(options.now.getTime() - random() * options.days * 86_400_000);
    const hasPrice = category.listingType !== 'JOB' || random() < 0.5;
    const photoCount = random() < 0.85 ? 1 + pickIndex(10) : 0;
    const labels = new Map(
      category.attributes.map((a) => [a.key, new Map(a.options.map((o) => [o.value, o.labels]))]),
    );
    const listing = {
      id: benchId(n),
      title,
      description: `${title}. ${pick(words)} ${pick(words)} ${pick(words)}.`,
      originalLocale: market === 'BG' ? 'bg' : 'tr',
      categoryId: category.id,
      attributes: values,
      priceMinor: hasPrice ? BigInt(priceFor(category, values.area) * 100) : null,
      currency,
      negotiable: random() < 0.4,
      swap: random() < 0.1,
      delivery: random() < 0.5 ? ['SHIPPING'] : ['PICKUP'],
      safePayment: random() < 0.3,
      placeId: place.id,
      neighborhood: null,
      sellerId: pick(sellers),
      publishedAt: published,
      updatedAt: published,
    };
    return {
      listing,
      category: {
        path: category.chain,
        listingType: category.listingType,
        names: category.names,
      },
      attributes: category.attributes.map((a) => ({
        key: a.key,
        type: a.type,
        labels: labels.get(a.key)!,
      })),
      place: { path: place.path, names: place.names, location: place.location },
      sellerBusiness: random() < 0.15,
      photos: {
        count: photoCount,
        coverKey: photoCount > 0 ? `public/listings/bench/${n}/p-1600.webp` : null,
      },
    };
  };

  return {
    next(n) {
      return buildDocument(draw(n));
    },
    listing(n) {
      return draw(n).listing;
    },
  };
}
