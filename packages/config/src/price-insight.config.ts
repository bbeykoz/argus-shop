import type { PriceInsightConfig } from './schema.js';

/**
 * "Bu fiyat iyi mi?" (rakip 1, ADR-0118): ilanın fiyatı benzer yayındaki ilanlarla karşılaştırılır.
 * Burada hangi ilanın "benzer" sayıldığı durur; eşikler market ayarındadır (`priceInsight`).
 */
export type PriceScopeId = 'model' | 'series' | 'engine' | 'district' | 'city';

export interface PriceNear {
  /** Sayı alanı (katalog anahtarı). */
  readonly key: string;
  /** Mutlak fark (ör. yıl ± 2) ya da oran (ör. alan ± %30). */
  readonly by: number;
  readonly ratio?: boolean;
}

export interface PriceScope {
  readonly id: PriceScopeId;
  /** Aynı olması gereken seçim alanları; ilanda boşsa kapsam atlanır. */
  readonly same: readonly string[];
  readonly near: readonly PriceNear[];
  /** Aynı ilçe ya da il. */
  readonly place?: 'district' | 'city';
}

export interface PriceComparison {
  /** `AREA`: metrekare fiyatı karşılaştırılır. */
  readonly basis: 'TOTAL' | 'AREA';
  /** Dardan genişe; yeterli ilan bulunan ilk kapsam kullanılır. */
  readonly scopes: readonly PriceScope[];
}

const CHAIN: PriceComparison = {
  basis: 'TOTAL',
  scopes: [
    {
      id: 'model',
      same: ['brand', 'series', 'model'],
      near: [
        { key: 'year', by: 1 },
        { key: 'km', by: 0.4, ratio: true },
      ],
    },
    {
      id: 'series',
      same: ['brand', 'series'],
      near: [
        { key: 'year', by: 2 },
        { key: 'km', by: 0.5, ratio: true },
      ],
    },
    { id: 'series', same: ['brand', 'series'], near: [{ key: 'year', by: 3 }] },
  ],
};

const MOTORCYCLES: PriceComparison = {
  basis: 'TOTAL',
  scopes: [
    {
      id: 'engine',
      same: ['brand'],
      near: [
        { key: 'engineCc', by: 0.1, ratio: true },
        { key: 'year', by: 2 },
      ],
    },
  ],
};

const homes = (basis: PriceComparison['basis']): PriceComparison => ({
  basis,
  scopes: [
    {
      id: 'district',
      same: ['rooms'],
      near: [{ key: 'area', by: 0.3, ratio: true }],
      place: 'district',
    },
    {
      id: 'district',
      same: [],
      near: [{ key: 'area', by: 0.3, ratio: true }],
      place: 'district',
    },
    {
      id: 'city',
      same: ['rooms'],
      near: [{ key: 'area', by: 0.3, ratio: true }],
      place: 'city',
    },
    { id: 'city', same: [], near: [{ key: 'area', by: 0.3, ratio: true }], place: 'city' },
  ],
});

/** Kategori anahtarı → karşılaştırma. Burada olmayan kategoride gösterge yoktur. */
export const PRICE_COMPARISONS: Readonly<Record<string, PriceComparison>> = {
  'vehicles.cars': CHAIN,
  'vehicles.suv': CHAIN,
  'vehicles.electric': CHAIN,
  'vehicles.vans': CHAIN,
  'vehicles.motorcycles': MOTORCYCLES,
  'realEstate.housing.sale': homes('AREA'),
  'realEstate.housing.rent': homes('TOTAL'),
};

/** Emlak endeksinin saydığı ilanlar (ADR-0132): satılık ve kiralık konut. */
export const PROPERTY_INDEX_CATEGORIES = {
  SALE: 'realEstate.housing.sale',
  RENT: 'realEstate.housing.rent',
} as const;
export type PropertyIndexKind = keyof typeof PROPERTY_INDEX_CATEGORIES;

export const isPropertyIndexCategory = (key: string | undefined): boolean =>
  Object.values(PROPERTY_INDEX_CATEGORIES).some((category) => category === key);

export const PRICE_VERDICTS = ['suspicious', 'great', 'good', 'fair', 'high'] as const;
export type PriceVerdict = (typeof PRICE_VERDICTS)[number];

/** Benzer ilanların ortancasından farka göre karar (baz puan; eksi: daha ucuz). */
export function priceVerdict(
  differenceBasisPoints: number,
  config: Pick<
    PriceInsightConfig,
    'suspiciousBelowBps' | 'greatBelowBps' | 'goodBelowBps' | 'highAboveBps'
  >,
): PriceVerdict {
  if (differenceBasisPoints <= -config.suspiciousBelowBps) return 'suspicious';
  if (differenceBasisPoints <= -config.greatBelowBps) return 'great';
  if (differenceBasisPoints <= -config.goodBelowBps) return 'good';
  return differenceBasisPoints >= config.highAboveBps ? 'high' : 'fair';
}
