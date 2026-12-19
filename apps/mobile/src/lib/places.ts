import type { Locale, Market } from '@argus/types';
import type { ApiClient } from './api/client';
import type { PlaceView } from './api/listing-types';

/** Yer birimleri market, dil ve üst birim başına bir kez çekilir; hata önbellekte kalmaz. */
const cache = new Map<string, Promise<readonly PlaceView[] | null>>();

export function loadPlaces(
  api: ApiClient,
  market: Market,
  locale: Locale,
  parent?: string,
): Promise<readonly PlaceView[] | null> {
  const key = `${market}:${locale}:${parent ?? ''}`;
  let entry = cache.get(key);
  if (!entry) {
    const query = parent ? `?parent=${encodeURIComponent(parent)}` : '';
    entry = api
      .request<PlaceView[]>(`/v1/places${query}`, { auth: false })
      .then((result) => (result.ok ? result.data : null));
    cache.set(key, entry);
    void entry.then((rows) => {
      if (!rows) cache.delete(key);
    });
  }
  return entry;
}

export function clearPlaceCache(): void {
  cache.clear();
}
