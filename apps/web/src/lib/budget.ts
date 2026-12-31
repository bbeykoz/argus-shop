import {
  BUDGET_CATEGORIES,
  BUDGET_MODES,
  BUDGET_SCALES,
  categoryLook,
  type BudgetMode,
} from '@argus/config';
import type { Currency, Locale, Market } from '@argus/types';
import { homeTopics } from './home-topics';
import type { CategoryNode, ListingCard, SearchResult } from './listing-api';
import { encodeSearch } from './search-url';

/** Kategori başına gösterilen fotoğraflı ilan sayısı. */
export const BUDGET_PHOTOS = 3;

/** Bütçeye uyan bir kategori: kaç ilan var, bütçeye en yakın olanlar hangileri. */
export interface BudgetGroup {
  readonly key: string;
  readonly name: string;
  readonly icon: string;
  readonly tint: string;
  readonly count: number;
  /** Sayı alt sınırdır ("10.000+"). */
  readonly more: boolean;
  /** Kategorinin bütçeyle süzülmüş listesi. */
  readonly href: string;
  readonly listings: readonly {
    readonly id: string;
    readonly title: string;
    readonly price: string;
    readonly cover: string;
    readonly href: string;
  }[];
}

export interface BudgetAnswer {
  readonly groups: readonly BudgetGroup[];
}

export interface BudgetRequest {
  readonly mode: BudgetMode;
  readonly step: number;
}

/** Yalnızca ölçekteki duraklar geçerlidir: yanıtlar önbellekte sınırlı sayıda kalır. */
export function parseBudget(
  market: Market,
  mode: string | null,
  step: string | null,
): BudgetRequest | null {
  if (!(BUDGET_MODES as readonly string[]).includes(mode ?? '')) return null;
  if (!step || !/^\d{1,2}$/.test(step)) return null;
  const request = { mode: mode as BudgetMode, step: Number(step) };
  return request.step < BUDGET_SCALES[market][request.mode].steps.length ? request : null;
}

/** Durağın tutarı kuruş/cent olarak. */
export const budgetMinor = (market: Market, { mode, step }: BudgetRequest): number =>
  BUDGET_SCALES[market][mode].steps[step]! * 100;

export interface BudgetCategory {
  readonly key: string;
  readonly id: string;
  readonly name: string;
  readonly path: readonly string[];
}

/** Ölçeğin markette açık kategorileri. */
export function budgetCategories(
  tree: readonly CategoryNode[],
  mode: BudgetMode,
): BudgetCategory[] {
  return BUDGET_CATEGORIES[mode].flatMap((key) => {
    const [topic] = homeTopics(tree, [key]);
    return topic ? [{ key, id: topic.id, name: topic.name, path: topic.path }] : [];
  });
}

/** Bütçeye en yakın, fotoğraflı ilanlar; toplam sayı aynı yanıttadır. */
export const budgetApiPath = (categoryId: string, maxMinor: number): string =>
  `/v1/search?category=${categoryId}&priceMax=${maxMinor}&sort=priceDesc&size=${BUDGET_PHOTOS}`;

export function budgetGroup(
  category: BudgetCategory,
  result: SearchResult,
  options: {
    readonly maxMinor: number;
    readonly currency: Currency;
    readonly locale: Locale;
    readonly price: (price: NonNullable<ListingCard['price']>) => string;
    readonly categoryHref: (
      path: readonly string[],
      query: Record<string, string | string[]>,
    ) => string;
    readonly listingHref: (card: ListingCard) => string;
  },
): BudgetGroup {
  const { icon, tint } = categoryLook(category.key);
  const { query } = encodeSearch(
    { attributes: {}, priceMax: options.maxMinor },
    { currency: options.currency, locale: options.locale },
  );
  return {
    key: category.key,
    name: category.name,
    icon,
    tint,
    count: result.total.value,
    more: !result.total.exact,
    href: options.categoryHref(category.path, query),
    listings: result.items.flatMap((card) =>
      card.cover && card.price
        ? [
            {
              id: card.id,
              title: card.title,
              price: options.price(card.price),
              cover: card.cover,
              href: options.listingHref(card),
            },
          ]
        : [],
    ),
  };
}
