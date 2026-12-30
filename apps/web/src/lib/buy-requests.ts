import { categoryLook, type CategoryLook } from '@argus/config';
import { decodeId, type Locale } from '@argus/types';
import type { CategoryNode, ListingCard, MoneyView } from './listing-api';

/** Alım ilanı (rakip farkı 6, ADR-0134): API görünümleri. */

export type BuyRequestState = 'ACTIVE' | 'EXPIRED' | 'CLOSED' | 'HIDDEN';

export interface BuyRequestCategory {
  readonly id: string;
  readonly key: string;
  readonly name: string;
  readonly slug: string;
}

export interface BuyRequestCardData {
  /** `tr_<uuid>`. */
  readonly id: string;
  readonly title: string;
  /** Yazıldığı dil (makine çevirisi yok). */
  readonly locale: Locale;
  /** Kökten yaprağa; markette kapatılan kategoride null. */
  readonly category: readonly BuyRequestCategory[] | null;
  readonly place: readonly string[];
  /** Boşsa teklife açık. */
  readonly budget: MoneyView | null;
  readonly state: BuyRequestState;
  readonly offerCount: number;
  readonly createdAt: string;
  readonly expiresAt: string;
}

/** `GET /v1/buy-requests`. */
export interface BuyRequestPage {
  readonly enabled: boolean;
  readonly total: number;
  /** Kök kategori kimliği → yayındaki alım ilanı sayısı. */
  readonly roots: Readonly<Record<string, number>>;
  readonly items: readonly BuyRequestCardData[];
  readonly nextPage: number | null;
}

/** `GET /v1/buy-requests/:id`. */
export interface BuyRequestDetail extends BuyRequestCardData {
  readonly description: string;
  /** Maskeli ad ("B*** K***"). */
  readonly author: string;
  readonly offers: readonly ListingCard[];
}

/** `GET /v1/me/buy-requests/:id`: ziyaretçinin bu alım ilanındaki hâli. */
export interface BuyRequestViewer {
  readonly mine: boolean;
  readonly listings: readonly (ListingCard & { readonly offered: boolean })[];
}

/** `GET /v1/me/buy-requests` öğesi; `note` gizleme gerekçesi. */
export interface MyBuyRequest extends BuyRequestCardData {
  readonly note: string | null;
}

/** Kimlik yola yazılır: yol ve sorgu ekleme denemelerine karşı. */
export const isRequestId = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[a-z]{2}_[0-9a-f-]{36}$/.test(value) &&
  decodeId(value) !== undefined;

/** API sınırıyla aynı büyüklükte: bundan sonraki sayfa boştur. */
const PAGE_MAX = 100;

export interface RequestListState {
  /** Seçili kök kategori. */
  readonly root: CategoryNode | null;
  /** Adreste birden, API'de sıfırdan başlar. */
  readonly page: number;
}

type Query = Readonly<Record<string, string | string[] | undefined>>;

/** Adresten bölüm ve sayfa; bilinmeyen değer yok sayılır. */
export function requestListState(query: Query, tree: readonly CategoryNode[]): RequestListState {
  const page = Number(query.page);
  return {
    root: tree.find((node) => node.slug === query.category) ?? null,
    page: Number.isInteger(page) && page > 1 && page <= PAGE_MAX ? page : 1,
  };
}

/** Bölümün ya da sayfanın adres sorgusu; varsayılan değer yazılmaz. */
export function requestListQuery({ root, page }: RequestListState): Record<string, string> {
  return {
    ...(root ? { category: root.slug } : {}),
    ...(page > 1 ? { page: String(page) } : {}),
  };
}

export function requestListPath({ root, page }: RequestListState): string {
  const query = new URLSearchParams({ page: String(page - 1) });
  if (root) query.set('category', root.id);
  return `/v1/buy-requests?${query}`;
}

const DAY_MS = 86_400_000;

/** Kalan gün, yukarı yuvarlanır; son yirmi dört saatte 0. */
export function daysLeft(expiresAt: string, now: number): number {
  const left = Date.parse(expiresAt) - now;
  return left <= DAY_MS ? 0 : Math.ceil(left / DAY_MS);
}

/** Yaprak kategorinin rengi ve simgesi. */
export function requestLook(card: Pick<BuyRequestCardData, 'category'>): CategoryLook {
  return categoryLook(card.category?.at(-1)?.key ?? '');
}

/** Kâğıdın altındaki şerit sayısı; biri hep kalır, ilan "bitmiş" görünmesin. */
export const NOTE_STRIPS = 7;

/** Gelen öneri kadar şerit koparılmıştır; hangilerinin koptuğu sabittir. */
const TORN_ORDER = [2, 5, 0, 3, 6, 1] as const;

export function tornStrips(offerCount: number): ReadonlySet<number> {
  return new Set(TORN_ORDER.slice(0, Math.max(0, offerCount)));
}
