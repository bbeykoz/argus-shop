import { itemCount, NewsletterContentService } from './newsletter-content.service.js';

const card = (id: string, extra: object = {}) => ({
  id,
  slug: `urun-${id}`,
  title: `Ürün ${id}`,
  price: { amountMinor: 1_000, currency: 'TRY' },
  cover: null,
  store: { name: 'Mağaza' },
  ...extra,
});

it('mağaza ürünleri; fiyatı düşen ürün ikinci bölümde yinelenmez, fiyatsız ürün yok', async () => {
  const previousPrice = { amountMinor: 2_000, currency: 'TRY' };
  const search = {
    search: vi.fn(async (_market: string, _locale: string, params: { priceDrop?: boolean }) => ({
      items: params.priceDrop
        ? [card('a', { previousPrice })]
        : [card('a'), card('b', { store: null }), card('c', { price: null })],
    })),
  };
  const coupons = { platform: vi.fn(async () => [{ code: 'ARGUS50' }]) };
  const service = new NewsletterContentService(search as never, coupons as never);
  const content = await service.load('TR', 'tr');
  expect(content.drops).toMatchObject([{ id: 'a', previousPrice, store: 'Mağaza' }]);
  expect(content.popular).toMatchObject([{ id: 'b', previousPrice: null, store: null }]);
  expect(itemCount(content)).toBe(3);
  for (const [, , params] of search.search.mock.calls) {
    expect(params).toMatchObject({ store: true, photos: true });
  }
});
