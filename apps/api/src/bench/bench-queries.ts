import { stableId } from '../catalog/seed/stable-id.js';
import { placeId } from '../places/places.service.js';
import type { SearchParams } from '../search/search.schemas.js';

export interface BenchQuery {
  readonly name: string;
  readonly params: SearchParams;
}

const CARS = stableId('category:vehicles.cars');
const VEHICLES = stableId('category:vehicles');
const RENT = stableId('category:realEstate.housing.rent');
const SALE = stableId('category:realEstate.housing.sale');
const ISTANBUL = placeId('TR', '34');
const ANKARA = placeId('TR', '06');

/**
 * TR ölçüm sorguları: kategori sayfası, süzgeç, metin, doğal sorgu ve konum karışımı. Hepsi
 * süzgeç sayımlarıyla (facet) çalışır; sayfa bunları her istekte ister.
 */
export const TR_BENCH_QUERIES: readonly BenchQuery[] = [
  { name: 'ana sayfa: en yeni', params: { sort: 'newest', size: 8, attributes: {} } },
  { name: 'kategori: otomobil', params: { category: CARS, attributes: {} } },
  {
    name: 'otomobil: marka + yıl + km',
    params: {
      category: CARS,
      attributes: { brand: { values: ['renault'] }, year: { min: 2018 }, km: { max: 100_000 } },
    },
  },
  {
    name: 'otomobil: marka + model + fiyat',
    params: {
      category: CARS,
      priceMin: 50_000_000,
      priceMax: 150_000_000,
      attributes: { brand: { values: ['volkswagen'] }, series: { values: ['volkswagen-passat'] } },
    },
  },
  {
    name: 'otomobil: ucuzdan pahalıya, kurumsal',
    params: { category: CARS, sort: 'priceAsc', business: true, attributes: {} },
  },
  {
    name: 'vasıta: güvenli öde + fotoğraflı + 7 gün',
    params: { category: VEHICLES, safePay: true, photos: true, since: '7d', attributes: {} },
  },
  {
    name: 'kiralık: İstanbul + 2+1 + fiyat',
    params: {
      category: RENT,
      place: ISTANBUL,
      priceMax: 5_000_000,
      attributes: { rooms: { values: ['2-1'] } },
    },
  },
  {
    name: 'satılık: Ankara, en yakın',
    params: { category: SALE, place: ANKARA, sort: 'nearest', attributes: {} },
  },
  {
    name: 'konum: 10 km yakın',
    params: { near: { lat: 41.0082, lng: 28.9784 }, radiusKm: 10, sort: 'nearest', attributes: {} },
  },
  { name: 'metin: renault clio', params: { q: 'renault clio', attributes: {} } },
  { name: 'metin: yazım hatası', params: { q: 'renaut clo', attributes: {} } },
  { name: 'metin: telefon (Kiril)', params: { q: 'телефон', attributes: {} } },
  {
    name: 'doğal sorgu: İstanbul Kadıköy 2+1 kiralık',
    params: { q: 'İstanbul Kadıköy 2+1 kiralık', attributes: {} },
  },
  { name: 'derin sayfa: otomobil 20. sayfa', params: { category: CARS, page: 20, attributes: {} } },
];

/** Sıralı süreler (ms) üzerinde yüzdelik (en yakın sıra yöntemi). */
export function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return Number.NaN;
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length, Math.max(1, rank)) - 1]!;
}

export interface LatencySummary {
  readonly count: number;
  readonly p50: number;
  readonly p95: number;
  readonly p99: number;
  readonly max: number;
}

export function summarize(samples: readonly number[]): LatencySummary {
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    count: sorted.length,
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    p99: percentile(sorted, 99),
    max: sorted.at(-1) ?? Number.NaN,
  };
}
