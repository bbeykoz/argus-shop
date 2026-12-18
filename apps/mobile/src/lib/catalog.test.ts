import { fakeFetch, memoryTokens } from '../test/fakes';
import { createApiClient } from './api/client';
import type { CategoryNode } from './api/listing-types';
import { categoryIcon, clearCategoryCache, findCategory, loadCategories } from './catalog';

function node(id: string, children: CategoryNode[] = []): CategoryNode {
  return { id, key: id, name: id, slug: id, listingType: 'PHYSICAL', icon: null, children };
}

const TREE = [node('vasita', [node('otomobil', [node('sedan')])]), node('emlak')];

function api(fetch: typeof globalThis.fetch) {
  return createApiClient({
    baseUrl: 'https://api.test',
    tokens: memoryTokens(),
    context: () => ({ market: 'TR', locale: 'tr', deviceId: 'device-0123456789abcdef' }),
    unavailableMessage: () => 'yok',
    fetchImpl: fetch,
  });
}

beforeEach(() => clearCategoryCache());

describe('findCategory', () => {
  it('derindeki kategoriyi yoluyla bulur', () => {
    const found = findCategory(TREE, 'sedan');
    expect(found?.path.map((c) => c.id)).toEqual(['vasita', 'otomobil', 'sedan']);
    expect(findCategory(TREE, 'yok')).toBeNull();
  });
});

describe('categoryIcon', () => {
  it('katalog simgesini Ionicons adına çevirir', () => {
    expect(categoryIcon('car')).toBe('car-outline');
    expect(categoryIcon('bilinmeyen')).toBe('pricetag-outline');
    expect(categoryIcon(null)).toBe('pricetag-outline');
  });
});

describe('loadCategories', () => {
  it('market ve dil başına bir kez çeker', async () => {
    const { fetch, calls } = fakeFetch({
      'GET /v1/categories': () => ({ status: 200, body: TREE }),
    });
    const client = api(fetch);
    await loadCategories(client, 'TR', 'tr');
    expect(await loadCategories(client, 'TR', 'tr')).toHaveLength(2);
    await loadCategories(client, 'TR', 'en');
    expect(calls).toHaveLength(2);
  });

  it('hatayı önbellekte tutmaz', async () => {
    let fail = true;
    const { fetch, calls } = fakeFetch({
      'GET /v1/categories': () => (fail ? { status: 500 } : { status: 200, body: TREE }),
    });
    const client = api(fetch);
    expect(await loadCategories(client, 'BG', 'bg')).toBeNull();
    fail = false;
    await Promise.resolve();
    expect(await loadCategories(client, 'BG', 'bg')).toHaveLength(2);
    expect(calls).toHaveLength(2);
  });
});
