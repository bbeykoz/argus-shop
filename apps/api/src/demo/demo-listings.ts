import type { Currency, Market } from '@argus/types';
import type { BenchAttribute, BenchCategory, BenchCorpus } from '../bench/bench-corpus.js';
import { createGenerator, seededRandom } from '../bench/bench-generator.js';
import { stableId } from '../catalog/seed/stable-id.js';
import {
  BIG_CITIES,
  demoPrice,
  ITEM_NAMES,
  listingCount,
  PHRASES,
  priceLevel,
  scenesOf,
  storeOnly,
  TEXT_VALUES,
  toneOf,
  type DemoLocale,
} from './demo-content.js';
import { PALETTE_KEYS, PALETTES, type PaletteKey, type SceneKey } from './demo-scenes.js';

const DAY = 86_400_000;
const HOUR = 3_600_000;

export interface ListingSeller {
  readonly id: string;
  /** Mağazanın sattığı kategori önekleri; bireysel satıcıda boş. */
  readonly sells: readonly string[];
}

export interface DemoListing {
  readonly id: string;
  readonly sellerId: string;
  readonly categoryId: string;
  readonly categoryKey: string;
  readonly title: string;
  readonly description: string;
  readonly attributes: Readonly<Record<string, unknown>>;
  readonly priceMinor: bigint;
  /** Üç gün önceki fiyat ("Fiyatı düşenler"). */
  readonly oldPriceMinor: bigint | null;
  readonly negotiable: boolean;
  readonly swap: boolean;
  readonly delivery: readonly ('PICKUP' | 'SHIPPING' | 'DIGITAL')[];
  readonly safePayment: boolean;
  readonly stock: number | null;
  readonly placeId: string | null;
  readonly publishedAt: Date;
  readonly photos: readonly { scene: SceneKey; color: PaletteKey; view: number }[];
  /** Anında teslim edilen dijital üründe yüklenecek kod sayısı. */
  readonly codes: number;
}

/** Kategorinin türünü söyleyen seçim alanları: "Motoryat", "Çekme karavan". */
const SUBTYPES = ['marineType', 'airType', 'caravanType', 'commercialType', 'serviceType'];
const ROOM_AREA: Readonly<Record<string, number>> = {
  '1-0': 42,
  '1-1': 62,
  '2-1': 95,
  '3-1': 130,
  '4-1': 175,
  '5-plus': 240,
};

/** Aynı modelin ilanları: gerçek pazardaki gibi ilanların çoğu birkaç popüler modeldendir. */
const POPULAR_MODELS = 3;
const MODEL_KEYS = ['brand', 'series', 'model'] as const;

/** Konut ilanlarının çoğu bu şehirlerde: aynı şehirde karşılaştırılacak ilan bulunur. */
const FOCUS_CITIES: ReadonlySet<string> = new Set(['İstanbul', 'София']);

const covers = (sells: readonly string[], key: string) =>
  sells.some((prefix) => key === prefix || key.startsWith(`${prefix}.`));

/** Örnek ilanlar: aynı tohum aynı ilanları (ve kimlikleri) üretir. */
export function createDemoListings(options: {
  readonly corpus: BenchCorpus;
  readonly market: Market;
  readonly currency: Currency;
  readonly locale: DemoLocale;
  readonly sellers: readonly ListingSeller[];
  readonly now: Date;
  readonly seed: number;
  /** Kategori başına en çok ilan (testte küçük tutulur). */
  readonly maxPerCategory?: number;
}): DemoListing[] {
  const { corpus, market, currency, locale, sellers, now } = options;
  const random = seededRandom(options.seed);
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!;
  const between = (min: number, max: number) => Math.round(min + random() * (max - min));
  const cities = corpus.places.filter(
    (place) =>
      BIG_CITIES.has(place.names.at(-2) ?? '') ||
      (place.path.length === 2 && BIG_CITIES.has(place.names[0] ?? '')),
  );
  const focus = cities.filter((place) => place.names.some((name) => FOCUS_CITIES.has(name)));
  const people = sellers.filter((seller) => seller.sells.length === 0);

  const sellerFor = (key: string): { seller: ListingSeller; store: boolean } => {
    const stores = sellers.filter((seller) => covers(seller.sells, key));
    const store = stores.length > 0 && (storeOnly(key) || random() < 0.55);
    return { seller: pick(store ? stores : people), store };
  };

  const label = (attribute: BenchAttribute | undefined, value: unknown) =>
    attribute?.options.find((option) => option.value === value)?.labels[0];

  /** Üreticinin rastgele değerlerini inandırıcı aralığa çeker. */
  const realistic = (category: BenchCategory, drawn: Readonly<Record<string, unknown>>) => {
    const values: Record<string, unknown> = { ...drawn };
    for (const attribute of category.attributes) {
      const { key } = attribute;
      if (attribute.type === 'TEXT') {
        // Dersin konusu başlıkla aynıdır.
        const texts = key === 'subject' ? ITEM_NAMES[locale][category.key] : TEXT_VALUES[key];
        if (texts) values[key] = pick(texts);
        else delete values[key];
      } else if (attribute.type === 'SELECT' && /^body[A-Z]/.test(key)) {
        if (random() < 0.85) values[key] = 'original';
      }
    }
    const set = (key: string, value: () => number) => {
      if (key in values) values[key] = value();
    };
    const age = category.key === 'vehicles.classic' ? between(32, 65) : between(0, 16);
    set('year', () => now.getUTCFullYear() - age);
    set('km', () => Math.round((age + 0.4) * between(7_000, 19_000)));
    set('hours', () => between(200, 9_000));
    set('engineHours', () => between(40, 1_800));
    set('flightHours', () => between(150, 4_500));
    set('lengthM', () => between(4, 24));
    set('beds', () => between(2, 6));
    set('rangeKm', () => between(260, 620));
    set('batteryKwh', () => between(38, 98));
    set('level', () => between(10, 320));
    set('amount', () => pick([100, 500, 1_000, 5_000, 10_000]));
    set('floorCount', () => between(3, 14));
    set('floor', () => between(0, Number(values.floorCount ?? 9)));
    set('duesMonthly', () => between(3, 30) * (currency === 'EUR' ? 4 : 100));
    const base = category.key.startsWith('realEstate.land')
      ? between(250, 6_000)
      : category.key.startsWith('realEstate.building')
        ? between(350, 2_400)
        : category.key.startsWith('realEstate.tourism')
          ? between(700, 6_000)
          : between(45, 260);
    set('area', () => {
      const typical = ROOM_AREA[String(values.rooms)];
      return typical ? between(typical * 0.85, typical * 1.2) : base;
    });
    return values;
  };

  const titleFor = (category: BenchCategory, values: Readonly<Record<string, unknown>>) => {
    const attribute = (key: string) => category.attributes.find((a) => a.key === key);
    const text = (key: string) => {
      const value = values[key];
      if (typeof value === 'string' && /(^|-)other$/.test(value)) return undefined;
      return label(attribute(key), value);
    };
    const tone = toneOf(category.key);
    const own = category.ownNames[0] ?? category.key;
    const parts: (string | undefined)[] = [];
    if (attribute('series')) {
      parts.push(text('brand'), text('series'), text('model'), String(values.year ?? '') || own);
      if (parts.slice(0, 3).every((part) => !part)) parts.unshift(own);
    } else if (tone === 'property') {
      // "Satılık" ve "Kiralık" tek başına anlamsız: konut tipi veya üst kategori eklenir.
      const kind = text('propertyType') ?? (category.names.length > 2 ? category.names.at(-2) : '');
      parts.push(own, text('rooms'), kind, `${String(values.area)} m²`);
    } else if (tone === 'digital') {
      const amount = values.denomination ?? values.amount;
      parts.push(text('game'), own, amount === undefined ? undefined : String(amount));
    } else {
      const names = ITEM_NAMES[locale][category.key];
      const subtype = SUBTYPES.map(text).find(Boolean);
      const size = text('size');
      parts.push(
        text('brand') ??
          // Metin alanındaki marka; "Diğer" seçeneği (`other`) başlıkta yazılmaz.
          ((tone === 'item' || tone === 'unused') && values.brand !== 'other'
            ? (values.brand as string | undefined)
            : undefined),
        (values.subject as string | undefined) ?? (names ? pick(names) : (subtype ?? own)),
        text('storage'),
        size && `(${size})`,
      );
    }
    const head = parts.filter(Boolean).join(' ').slice(0, 70).trim();
    return `${head}, ${pick(PHRASES[locale][tone].title)}`;
  };

  const listings: DemoListing[] = [];
  corpus.categories.forEach((category, index) => {
    const count = Math.min(listingCount(category.key), options.maxPerCategory ?? Infinity);
    const generator = createGenerator(
      { categories: [category], places: corpus.places },
      market,
      currency,
      { seed: options.seed + index + 1, now, days: 1, sellers: [''] },
    );
    const tone = toneOf(category.key);
    const digital = category.listingType === 'DIGITAL';
    const physical = category.listingType === 'PHYSICAL';
    const chained = category.attributes.some((a) => a.key === 'series');
    const housing = category.key.startsWith('realEstate.housing.');
    const popular: Record<string, unknown>[] = [];
    for (let n = 0; n < count; n += 1) {
      const values = realistic(
        category,
        generator.listing(n).attributes as Record<string, unknown>,
      );
      if (chained && popular.length < POPULAR_MODELS) {
        if (values.series) popular.push(values);
      } else if (chained && count > 20 && random() < 0.7) {
        const like = pick(popular);
        for (const key of MODEL_KEYS) {
          if (like[key] === undefined) delete values[key];
          else values[key] = like[key];
        }
        if (typeof like.year === 'number') {
          values.year = Math.min(now.getUTCFullYear(), like.year + between(-2, 2));
          values.km = Math.round(
            (now.getUTCFullYear() - Number(values.year) + 0.4) * between(9_000, 16_000),
          );
        }
      }
      const nearby = housing && focus.length > 0 && random() < 0.6 ? focus : cities;
      const place = digital
        ? null
        : pick(random() < 0.75 && nearby.length > 0 ? nearby : corpus.places);
      const { seller, store } = sellerFor(category.key);
      const price = demoPrice(
        category.key,
        typeof values.area === 'number' ? values.area : undefined,
        currency,
        chained
          ? () =>
              priceLevel(
                {
                  group: `${String(values.brand)} ${String(values.series)}`,
                  age: now.getUTCFullYear() - Number(values.year ?? now.getUTCFullYear()),
                },
                random,
              )
          : housing
            ? () => priceLevel({ group: place?.path[0] ?? '' }, random)
            : random,
      );
      const priceMinor = BigInt(price) * 100n;
      const dropped = physical && store && random() < 0.3;
      const color =
        typeof values.color === 'string' && values.color in PALETTES
          ? (values.color as PaletteKey)
          : pick(PALETTE_KEYS);
      const scenes = scenesOf(category.key);
      const scene = pick(scenes);
      const photoCount = digital ? 1 : between(1, 3);
      const title = titleFor(category, values);
      const body = PHRASES[locale][tone].body;
      const first = Math.floor(random() * body.length);
      listings.push({
        id: stableId(`demo:${market}:listing:${category.key}:${n}`),
        sellerId: seller.id,
        categoryId: category.id,
        categoryKey: category.key,
        title,
        description: [title, body[first]!, body[(first + 1) % body.length]!].join('\n'),
        attributes: values,
        priceMinor,
        oldPriceMinor: dropped ? BigInt(Math.round(price * 1.25)) * 100n : null,
        negotiable: tone === 'vehicle' || tone === 'property' ? random() < 0.5 : random() < 0.15,
        swap: tone === 'vehicle' && random() < 0.15,
        delivery: digital
          ? ['DIGITAL']
          : physical
            ? random() < 0.3
              ? ['SHIPPING', 'PICKUP']
              : ['SHIPPING']
            : ['PICKUP'],
        safePayment: digital || physical,
        stock: digital
          ? values.deliveryType === 'manual'
            ? between(5, 60)
            : null
          : physical && store
            ? between(2, 40)
            : null,
        placeId: place?.id ?? null,
        // Fiyatı düşen ilan en az iki hafta önce yayımlanmış olmalı.
        publishedAt: new Date(
          now.getTime() - (dropped ? between(16, 24) * DAY : between(1, 14 * 24) * HOUR),
        ),
        photos: Array.from({ length: photoCount }, (_, view) => ({ scene, color, view })),
        codes: digital && values.deliveryType === 'instant' ? 12 : 0,
      });
    }
  });
  return listings;
}
