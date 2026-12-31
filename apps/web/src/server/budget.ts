import { getMarketConfig } from '@argus/config';
import { formatPrice } from '@argus/i18n';
import { listingSlugParam, type Locale, type Market } from '@argus/types';
import { getPathname } from '../i18n/navigation';
import {
  budgetApiPath,
  budgetCategories,
  budgetGroup,
  budgetMinor,
  type BudgetAnswer,
  type BudgetRequest,
} from '../lib/budget';
import type { CategoryNode, SearchResult } from '../lib/listing-api';
import { PUBLIC_TTL, readCache, writeCache } from './public-cache';
import { categoryPathname } from './search-pages';

/** API okuması; sayfada ve rota işleyicisinde başlıklar farklı yerden gelir. */
export type BudgetRead = <T>(path: string) => Promise<T | null>;

/**
 * Bütçeye uyan ilanlar. Yanıt alınamazsa `null`: "0 ilan" denmez. Market, dil ve durak başına
 * kısa süre önbelleklenir.
 */
export async function loadBudget(
  market: Market,
  locale: Locale,
  request: BudgetRequest,
  read: BudgetRead,
): Promise<BudgetAnswer | null> {
  const cacheKey = `budget|${market}|${locale}|${request.mode}|${request.step}`;
  const hit = readCache<BudgetAnswer>(cacheKey);
  if (hit) return hit.value;
  const tree = await read<CategoryNode[]>('/v1/categories');
  if (!tree) return null;
  const { currency } = getMarketConfig(market);
  const maxMinor = budgetMinor(market, request);
  const groups = await Promise.all(
    budgetCategories(tree, request.mode).map(async (category) => {
      const result = await read<SearchResult>(budgetApiPath(category.id, maxMinor));
      return result
        ? budgetGroup(category, result, {
            maxMinor,
            currency,
            locale,
            price: (price) => formatPrice(price, locale),
            categoryHref: (path, query) => categoryPathname(locale, path, query),
            listingHref: (card) =>
              getPathname({
                href: {
                  pathname: '/listing/[slug]',
                  params: { slug: listingSlugParam(card.slug, card.id) },
                },
                locale,
              }),
          })
        : null;
    }),
  );
  if (groups.some((group) => group === null)) return null;
  const answer: BudgetAnswer = { groups: groups.filter((group) => group !== null) };
  writeCache(cacheKey, answer, PUBLIC_TTL.discovery);
  return answer;
}
