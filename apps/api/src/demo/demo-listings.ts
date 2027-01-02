import type { Currency, Market } from '@argus/types';
import type { BenchAttribute, BenchCategory, BenchCorpus } from '../bench/bench-corpus.js';
import { createGenerator, seededRandom } from '../bench/bench-generator.js';
import { stableId } from '../catalog/seed/stable-id.js';
import {
  BIG_CITIES,
  demoPrice,
  HOME_SPOTS,
  HOMES_PER_SPOT,
  ITEM_NAMES,
  levelOf,
  listingCount,
  phrasesOf,
  priceLevel,
  scalePrice,
  scenesOf,
  storeOnly,
  TEXT_VALUES,
  toneOf,
  type DemoLocale,
} from './demo-content.js';
import { demoModels, type DemoModel } from './demo-models.js';
import { demoSkin } from './demo-skins.js';
import { PALETTE_KEYS, PALETTES, type PaletteKey, type SceneKey } from './demo-scenes.js';

const DAY = 86_400_000;
const HOUR = 3_600_000;
/** İndirimden önceki fiyat, bugünkünün kaç katı: üründe değişken, araç ve emlakta ölçülü. */
const PRODUCT_DROPS = [1.25, 1.4, 1.2, 1.6, 1.3];
const BIG_DROPS = [1.15, 1.2, 1.18];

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
  /** İndirimden önceki fiyat ("Fiyatı düşenler", haftanın fırsatları). */
  readonly oldPriceMinor: bigint | null;
  readonly negotiable: boolean;
  readonly swap: boolean;
  readonly delivery: readonly ('PICKUP' | 'SHIPPING' | 'DIGITAL')[];
  readonly safePayment: boolean;
  readonly stock: number | null;
  /** Mağaza ürününün beden ve renkleri (ADR-0138); stokları toplamı `stock` olur. */
  readonly variants: readonly DemoVariant[];
  readonly placeId: string | null;
  readonly publishedAt: Date;
  /** İlandaki aracın fotoğraf klasörü. */
  readonly subject?: string;
  readonly photos: readonly { scene: SceneKey; color: PaletteKey; view: number }[];
  /** Anında teslim edilen dijital üründe yüklenecek kod sayısı. */
  readonly codes: number;
}

export interface DemoVariant {
  readonly size: string;
  readonly color: string;
  readonly stock: number;
}

/**
 * Örnek ürünün seçenek kayıtları (ilk ekleme ve yenileme aynı kimlikleri yazar). Üç üründen birinde
 * en büyük beden %10 pahalıdır (ADR-0152), tam 10 birime yuvarlanır.
 */
export function demoVariantRows({
  id,
  variants,
  priceMinor,
}: Pick<DemoListing, 'id' | 'variants' | 'priceMinor'>) {
  const top = Number.parseInt(id[0]!, 16) % 3 === 0 ? (variants.at(-1)?.size ?? '') : '';
  const dearer = top !== '' && variants.some(({ size }) => size !== top);
  const extra = ((priceMinor / 10n + 999n) / 1000n) * 1000n;
  return variants.map((variant, sortOrder) => ({
    id: stableId(`${id}:variant:${variant.size}:${variant.color}`),
    listingId: id,
    ...variant,
    extraMinor: dearer && variant.size === top ? extra : 0n,
    sortOrder,
  }));
}

/**
 * Ürünün bedenleri, üç üründe birinde renkleriyle birlikte. İlanın kendi değerleri hep vardır ve
 * stoktadır; bazı birleşimler tükenmiş görünür. Rastgele üreticiyi kullanmaz: öbür ilanlar değişmez.
 */
export function demoVariants(
  category: BenchCategory,
  values: Readonly<Record<string, unknown>>,
  turn: number,
): DemoVariant[] {
  const near = (key: string, before: number, count: number): string[] => {
    const own = values[key];
    const options =
      category.attributes
        .find((attribute) => attribute.key === key && attribute.type === 'SELECT')
        ?.options.map((option) => option.value)
        .filter((value) => value !== 'other') ?? [];
    const index = typeof own === 'string' ? options.indexOf(own) : -1;
    if (index < 0) return [''];
    const start = Math.max(0, Math.min(index - before, options.length - count));
    return options.slice(start, start + count);
  };
  const sizes = near('size', 2, 5);
  const colors = turn % 3 === 0 ? near('color', 1, 3) : [''];
  const rows = colors.flatMap((color, c) =>
    sizes.map((size, s) => ({ size, color, stock: ((turn + c * 5 + s * 3) * 7) % 11 })),
  );
  if (rows.length < 2) return [];
  return rows.map((row) =>
    (row.size === '' || row.size === values.size) &&
    (row.color === '' || row.color === values.color)
      ? { ...row, stock: row.stock + 2 }
      : row,
  );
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

/** Fotoğraftaki araçtan gelen alanlar: üreticinin rastgele değerleri bunlarda kullanılmaz. */
const MODEL_KEYS = [
  'brand',
  'series',
  'model',
  'body',
  'color',
  'fuel',
  'gear',
  'powerHp',
  'engineCc',
  'drive',
  'damageType',
];

/** Konut ilanlarının çoğu bu şehirlerde: aynı şehirde karşılaştırılacak ilan bulunur. */
const FOCUS_CITIES: ReadonlySet<string> = new Set(['İstanbul', 'София']);

/** Örnek konut yerleri bu marketin birimlerinden; ilçenin altı varsa merkezi (aynı adlı yer) seçilir. */
function homeSpots(places: BenchCorpus['places']) {
  return HOME_SPOTS.flatMap(([city, district, level]) => {
    const inside = places.filter((p) => p.names[0] === city && p.names[2] === district);
    const named = (fits: (name: string) => boolean) => inside.find((p) => fits(p.names.at(-2)!));
    const place = named((name) => name === district) ?? named((name) => city.startsWith(name));
    return place ? [{ place, level }] : [];
  });
}

const covers = (sells: readonly string[], key: string) =>
  sells.some((prefix) => key === prefix || key.startsWith(`${prefix}.`));

/** Örnek ilanlar: aynı tohum aynı ilanları (ve kimlikleri) üretir. */
const OWN_PICKS = ['vehicles.cars', 'realEstate.housing.sale', 'realEstate.housing.rent'] as const;

/**
 * Deneme hesabının kendi araç ve ev ilanları: afiş (ADR-0143) ve ilan yönetimi bunlarda denenir.
 * Öbür satıcıların ilanlarından kopyalanır, dizinin sonuna eklenir (fotoğraf sırası kaymaz).
 */
export function demoOwnListings(
  listings: readonly DemoListing[],
  ownerId: string,
  now: Date,
): DemoListing[] {
  return OWN_PICKS.flatMap((key) => {
    const source = listings.filter((listing) => listing.categoryKey === key).at(-1);
    return source
      ? [
          {
            ...source,
            id: stableId(`demo:own:${ownerId}:${key}`),
            sellerId: ownerId,
            oldPriceMinor: null,
            publishedAt: now,
          },
        ]
      : [];
  });
}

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
  // Her kategorinin kendi tohumu vardır: bir kategoride yapılan değişiklik öbürlerini kaydırmaz.
  let random = seededRandom(options.seed);
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!;
  const between = (min: number, max: number) => Math.round(min + random() * (max - min));
  const cities = corpus.places.filter(
    (place) =>
      BIG_CITIES.has(place.names.at(-2) ?? '') ||
      (place.path.length === 2 && BIG_CITIES.has(place.names[0] ?? '')),
  );
  const focus = cities.filter((place) => place.names.some((name) => FOCUS_CITIES.has(name)));
  const spots = homeSpots(corpus.places);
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

  /** İlan, fotoğraftaki araçtır; yıl ve kilometre birbirine uyar. */
  const asModel = (values: Record<string, unknown>, model: DemoModel) => {
    for (const key of MODEL_KEYS) delete values[key];
    const year = between(...model.years);
    const age = now.getUTCFullYear() - year + 0.4;
    // Klasik araç az yol yapar: yaşla sonsuza kadar artmaz.
    const km = Math.round(Math.min(age, 16) * between(7_000, 14_000));
    return { ...values, ...model.attributes, year, km };
  };

  const modelPrice = (
    [low, high]: readonly [number, number],
    [from, to]: readonly [number, number],
    year: number,
  ) => {
    const level = to > from ? (year - from) / (to - from) : random();
    return scalePrice((low + (high - low) * level) * (0.92 + random() * 0.14), currency);
  };

  const titleFor = (
    category: BenchCategory,
    values: Readonly<Record<string, unknown>>,
    turn: number,
  ) => {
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
      // Adlar sırayla: aynı kategorideki ilanlar aynı adı ancak liste bitince alır.
      const names = ITEM_NAMES[locale][category.key];
      const model = attribute('model')?.type === 'TEXT' ? values.model : undefined;
      const subtype = SUBTYPES.map(text).find(Boolean);
      const size = text('size');
      parts.push(
        text('brand') ??
          // Metin alanındaki marka; "Diğer" seçeneği (`other`) başlıkta yazılmaz.
          ((tone === 'item' || tone === 'unused') && values.brand !== 'other'
            ? (values.brand as string | undefined)
            : undefined),
        ((values.subject ?? model) as string | undefined) ??
          names?.[turn % names.length] ??
          subtype ??
          own,
        text('storage'),
        size && `(${size})`,
        model ? String(values.year) : undefined,
      );
    }
    const head = parts.filter(Boolean).join(' ').slice(0, 70).trim();
    return `${head}, ${pick(phrasesOf(locale, category.key).title)}`;
  };

  const listings: DemoListing[] = [];
  for (const category of corpus.categories) {
    const seed = options.seed + Math.floor(levelOf(category.key) * 1_000_000_000);
    random = seededRandom(seed);
    const generator = createGenerator(
      { categories: [category], places: corpus.places },
      market,
      currency,
      { seed: seed + 1, now, days: 1, sellers: [''] },
    );
    const tone = toneOf(category.key);
    const digital = category.listingType === 'DIGITAL';
    const physical = category.listingType === 'PHYSICAL';
    const chained = category.attributes.some((a) => a.key === 'series');
    const housing = category.key.startsWith('realEstate.housing.');
    const base = listingCount(category.key);
    const count = Math.min(
      base + (housing ? spots.length * HOMES_PER_SPOT : 0),
      options.maxPerCategory ?? Infinity,
    );
    const models = demoModels(category);
    for (let n = 0; n < count; n += 1) {
      const model = models[n % models.length];
      const drawn = realistic(category, generator.listing(n).attributes as Record<string, unknown>);
      const skin = demoSkin(category.key, n);
      const { gameServer: _server, server: _own, ...plain } = drawn;
      const values: Record<string, unknown> = skin
        ? { ...plain, ...skin.attributes }
        : model
          ? asModel(drawn, model)
          : drawn;
      const nearby = housing && focus.length > 0 && random() < 0.6 ? focus : cities;
      // Asıl ilanlardan sonrakiler sırayla endeksin yerlerine dağılır.
      const spot = n >= base ? spots[(n - base) % spots.length] : undefined;
      const place = digital
        ? null
        : (spot?.place ?? pick(random() < 0.75 && nearby.length > 0 ? nearby : corpus.places));
      const { seller, store } = sellerFor(category.key);
      const price = model?.price
        ? modelPrice(model.price, model.years, Number(values.year))
        : demoPrice(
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
              : spot
                ? () => Math.min(1, Math.max(0, spot.level + (random() - 0.5) * 0.3))
                : housing
                  ? () => priceLevel({ group: place?.path[0] ?? '' }, random)
                  : random,
          );
      const priceMinor = BigInt(price) * 100n;
      const shopDrop = physical && store && random() < 0.3;
      // Mağaza dışında altıda bir: haftanın fırsatlarında her dünyadan ilan olur (ADR-0131).
      const dropped = shopDrop || (!digital && !store && n % 6 === 2);
      const rates = physical ? PRODUCT_DROPS : BIG_DROPS;
      const rate = rates[n % rates.length]!;
      const color =
        typeof values.color === 'string' && values.color in PALETTES
          ? (values.color as PaletteKey)
          : pick(PALETTE_KEYS);
      const scenes = scenesOf(category.key);
      const scene = pick(scenes);
      // Skinin afişi oyununkidir: kılıç çizimi yanıltır.
      const photoCount = skin ? 0 : digital ? 1 : model ? 3 : between(1, 3);
      const variants = physical && store ? demoVariants(category, values, n) : [];
      // Beden seçilebiliyorsa başlıkta tek beden yazmaz.
      const sized = variants.some((variant) => variant.size !== '');
      const title =
        skin?.title ?? titleFor(category, sized ? { ...values, size: undefined } : values, n);
      const single = physical && store ? between(2, 40) : null;
      const { body } = phrasesOf(locale, category.key);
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
        oldPriceMinor: dropped ? BigInt(Math.round(price * rate)) * 100n : null,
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
          : variants.length > 0
            ? variants.reduce((sum, variant) => sum + variant.stock, 0)
            : single,
        variants,
        placeId: place?.id ?? null,
        // Fiyatı düşen ilan en az iki hafta önce yayımlanmış olmalı.
        publishedAt: new Date(
          now.getTime() - (dropped ? between(16, 24) * DAY : between(1, 14 * 24) * HOUR),
        ),
        ...(model && { subject: model.photo }),
        photos: Array.from({ length: photoCount }, (_, view) => ({ scene, color, view })),
        codes: digital && values.deliveryType === 'instant' ? 12 : 0,
      });
    }
  }
  return listings;
}
