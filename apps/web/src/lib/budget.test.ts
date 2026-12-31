import { BUDGET_SCALES } from '@argus/config';
import { describe, expect, it } from 'vitest';
import { budgetApiPath, budgetCategories, budgetGroup, budgetMinor, parseBudget } from './budget';
import type { CategoryNode, ListingCard, SearchResult } from './listing-api';

const node = (key: string, slug: string, children: CategoryNode[] = []): CategoryNode => ({
  id: `id-${key}`,
  key,
  name: key,
  slug,
  listingType: 'VEHICLE',
  icon: null,
  children,
});
const tree = [
  node('vehicles', 'vasita', [node('vehicles.cars', 'otomobil')]),
  node('realEstate', 'emlak', [
    node('realEstate.housing', 'konut', [node('realEstate.housing.rent', 'kiralik')]),
  ]),
];
const card = (id: string, patch: Partial<ListingCard> = {}): ListingCard => ({
  id,
  slug: 'renault-clio',
  title: 'Renault Clio',
  status: 'ACTIVE',
  price: { amountMinor: 900_000_00, currency: 'TRY' },
  cover: 'https://cdn.test/a.webp',
  place: [],
  safePayment: true,
  publishedAt: null,
  ...patch,
});

describe('bütçe bulucu', () => {
  it('yalnızca ölçekteki duraklar kabul edilir', () => {
    const last = BUDGET_SCALES.TR.buy.steps.length - 1;
    expect(parseBudget('TR', 'buy', String(last))).toEqual({ mode: 'buy', step: last });
    expect(parseBudget('TR', 'buy', String(last + 1))).toBeNull();
    expect(parseBudget('TR', 'rent', '-1')).toBeNull();
    expect(parseBudget('TR', 'rent', '1.5')).toBeNull();
    expect(parseBudget('TR', 'rent', null)).toBeNull();
    expect(parseBudget('TR', 'steal', '1')).toBeNull();
  });

  it('durağın tutarı kuruşa çevrilir', () => {
    expect(budgetMinor('TR', { mode: 'buy', step: 0 })).toBe(BUDGET_SCALES.TR.buy.steps[0]! * 100);
  });

  it('markette kapalı kategori atlanır', () => {
    expect(budgetCategories(tree, 'buy').map(({ path }) => path)).toEqual([['vasita', 'otomobil']]);
    expect(budgetCategories(tree, 'rent').map(({ path }) => path)).toEqual([
      ['emlak', 'konut', 'kiralik'],
    ]);
  });

  it('bütçeye en yakın ilanlar istenir', () => {
    const query = new URLSearchParams(budgetApiPath('id-1', 100_00).split('?')[1]);
    expect(query.get('priceMax')).toBe('10000');
    expect(query.get('sort')).toBe('priceDesc');
  });

  it('fotoğrafsız ilan karede yer almaz, sayıda vardır; bağlantı bütçeyle süzülür', () => {
    const [category] = budgetCategories(tree, 'buy');
    const result = {
      total: { value: 37, exact: true },
      items: [card('a'), card('b', { cover: null }), card('c')],
    } as unknown as SearchResult;
    const group = budgetGroup(category!, result, {
      maxMinor: 1_000_000_00,
      currency: 'TRY',
      locale: 'tr',
      price: ({ amountMinor }) => String(amountMinor),
      categoryHref: (path, query) => `/${path.join('/')}?${new URLSearchParams(query as never)}`,
      listingHref: ({ id }) => `/ilan/${id}`,
    });
    expect(group).toMatchObject({ key: 'vehicles.cars', count: 37, more: false, icon: 'car' });
    expect(group.listings.map(({ id }) => id)).toEqual(['a', 'c']);
    expect(new URL(group.href, 'https://x.test').searchParams.get('max')).toMatch(/^1\.?000\.?000/);
  });
});
