import type { Locale } from '@argus/types';
import type { NextRequest } from 'next/server';
import { serverEnv } from '../env';
import type { CategoryNode, SearchResult } from '../lib/listing-api';
import { resolveRequestMarket } from '../lib/market';
import {
  START_LISTINGS,
  START_PRODUCTS,
  START_STORES,
  startTopics,
  storeStart,
  topicCandidates,
  type SearchStart,
  type StartScope,
} from '../lib/search-start';
import type { FeaturedStore } from '../lib/stores';
import { PUBLIC_TTL, readCache, writeCache } from './public-cache';
import { routeApiGet } from './route-api';

/** Boş arama kutusunun önerileri. Yanıt vermeyen parça boş kalır; eksik sonuç saklanmaz. */
export async function loadSearchStart(
  request: NextRequest,
  scope: StartScope,
  locale: Locale,
): Promise<SearchStart> {
  const market = resolveRequestMarket(request.headers, serverEnv());
  const key = `search-start|${market}|${locale}|${scope}`;
  const hit = readCache<SearchStart>(key);
  if (hit) return hit.value;
  let complete = true;
  const read = async <T>(path: string): Promise<T | null> => {
    const { status, data } = await routeApiGet<T>(request, path, locale);
    if (status === 200 && data) return data;
    complete = false;
    return null;
  };
  const [suggested, trending] = await Promise.all([
    scope === 'store' ? loadStore(read) : loadGeneral(read),
    read<{ items: string[] }>('/v1/search-trends'),
  ]);
  const start: SearchStart = { ...suggested, trends: trending?.items ?? [] };
  if (complete) writeCache(key, start, PUBLIC_TTL.searchStart);
  return start;
}

type Read = <T>(path: string) => Promise<T | null>;

async function loadStore(read: Read): Promise<SearchStart> {
  // İndirimdekiler çıkarılınca da dört öneri kalsın.
  const wanted = START_PRODUCTS * 2;
  const [stores, popular, drops] = await Promise.all([
    read<{ items: FeaturedStore[] }>(`/v1/stores?size=${START_STORES}`),
    read<SearchResult>(`/v1/search?store=true&sort=popular&size=${wanted}`),
    read<SearchResult>(`/v1/search?store=true&priceDrop=true&size=${START_PRODUCTS}`),
  ]);
  return storeStart({
    stores: stores?.items ?? [],
    popular: popular?.items ?? [],
    drops: drops?.items ?? [],
  });
}

async function loadGeneral(read: Read): Promise<SearchStart> {
  const topics = topicCandidates((await read<CategoryNode[]>('/v1/categories')) ?? []);
  const results = await Promise.all(
    topics.map(async (topic) => {
      const result = await read<SearchResult>(
        `/v1/search?category=${topic.id}&sort=popular&size=${START_LISTINGS}`,
      );
      return [topic, result ? { total: result.total.value, items: result.items } : null] as const;
    }),
  );
  return { scope: 'general', topics: startTopics(results) };
}
