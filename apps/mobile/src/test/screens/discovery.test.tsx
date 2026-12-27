import { fireEvent, screen, userEvent, waitFor, within } from '@testing-library/react-native';
import * as Location from 'expo-location';
import { router, useLocalSearchParams } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import { Share } from 'react-native';
import DiscoverTab from '../../app/(tabs)/index';
import CategoryScreen from '../../app/category/[id]';
import FavoritesScreen from '../../app/favorites';
import ListingScreen from '../../app/listing/[id]';
import SearchScreen from '../../app/search';
import type {
  CategoryNode,
  FacetView,
  PlaceView,
  PublicListing,
} from '../../lib/api/listing-types';
import { clearCategoryCache } from '../../lib/catalog';
import { clearPlaceCache } from '../../lib/places';
import { card, result } from '../cards';
import { fakeFetch, memoryTokens, SESSION } from '../fakes';
import { ME, renderApp } from '../render';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Stack: { Screen: () => null },
}));

const TREE: CategoryNode[] = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    key: 'vehicles',
    name: 'Vasıta',
    slug: 'vasita',
    listingType: 'VEHICLE',
    icon: 'car',
    children: [
      {
        id: '22222222-2222-4222-8222-222222222222',
        key: 'cars',
        name: 'Otomobil',
        slug: 'otomobil',
        listingType: 'VEHICLE',
        icon: null,
        children: [],
      },
    ],
  },
];

beforeEach(() => {
  jest.clearAllMocks();
  clearCategoryCache();
});

const query = (url: string) => Object.fromEntries(new URL(`https://x${url}`).searchParams);

describe('Keşfet', () => {
  it('kategorileri, vitrini ve yeni ilanları gösterir; sona gelince sonraki sayfayı ekler', async () => {
    const { fetch, calls } = fakeFetch({
      'GET /v1/categories': () => ({ status: 200, body: TREE }),
      'GET /v1/search/showcase': () => ({ status: 200, body: { items: [card(50)] } }),
      'GET /v1/search': (call) =>
        query(call.url).cursor === 'c2'
          ? { status: 200, body: result([card(3)]) }
          : { status: 200, body: result([card(1), card(2)], { nextCursor: 'c2' }) },
    });
    await renderApp(<DiscoverTab />, { tokens: memoryTokens(), fetch });

    expect(await screen.findByTestId('category-vehicles')).toBeOnTheScreen();
    expect(await screen.findByTestId('discover-showcase')).toBeOnTheScreen();
    expect(await screen.findByText('İlan 1')).toBeOnTheScreen();
    expect(query(calls.find((c) => c.url.startsWith('/v1/search?'))!.url).sort).toBe('newest');

    await fireEvent(screen.getByTestId('tab-screen-discover'), 'onEndReached');
    expect(await screen.findByText('İlan 3')).toBeOnTheScreen();

    const user = userEvent.setup();
    await user.press(screen.getByTestId('category-vehicles'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/category/[id]',
      params: { id: TREE[0]!.id },
    });
    await user.press(screen.getByTestId('discover-search'));
    expect(router.push).toHaveBeenCalledWith('/search');
  });

  it('arama hata verirse tekrar denetir', async () => {
    let fail = true;
    const { fetch } = fakeFetch({
      'GET /v1/search': () =>
        fail
          ? { status: 503, body: { code: 'x', message: 'Arama kullanılamıyor' } }
          : { status: 200, body: result([card(1)]) },
    });
    await renderApp(<DiscoverTab />, { tokens: memoryTokens(), fetch });

    expect(await screen.findByText('Arama kullanılamıyor')).toBeOnTheScreen();
    fail = false;
    await userEvent.setup().press(screen.getByRole('button', { name: 'Tekrar dene' }));
    expect(await screen.findByText('İlan 1')).toBeOnTheScreen();
  });
});

describe('Kategori', () => {
  it('alt kategorileri ve tüm ilanlar düğmesini gösterir', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: TREE[0]!.id });
    const { fetch } = fakeFetch({ 'GET /v1/categories': () => ({ status: 200, body: TREE }) });
    const user = userEvent.setup();
    await renderApp(<CategoryScreen />, { tokens: memoryTokens(), fetch });

    await user.press(await screen.findByTestId('category-child-cars'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/search',
      params: { category: TREE[0]!.children[0]!.id, categoryName: 'Otomobil' },
    });
    await user.press(screen.getByTestId('category-all'));
    expect(router.push).toHaveBeenLastCalledWith({
      pathname: '/search',
      params: { category: TREE[0]!.id, categoryName: 'Vasıta' },
    });
  });

  it('bilinmeyen kategoride uyarır', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: 'yok' });
    const { fetch } = fakeFetch({ 'GET /v1/categories': () => ({ status: 200, body: TREE }) });
    await renderApp(<CategoryScreen />, { tokens: memoryTokens(), fetch });
    expect(await screen.findByText('Bu kategori bulunamadı.')).toBeOnTheScreen();
  });
});

describe('Arama', () => {
  const sub = {
    id: '33333333-3333-4333-8333-333333333333',
    name: 'Sedan',
    slug: 'sedan',
    count: 4,
  };

  it('kategori parametresiyle arar, toplamı gösterir, sıralama ve süzgeç uygular', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({
      category: TREE[0]!.id,
      categoryName: 'Vasıta',
    });
    const { fetch, calls } = fakeFetch({
      'GET /v1/search': () => ({
        status: 200,
        body: result([card(1), card(2)], {
          total: { value: 2, exact: true },
          facets: { categories: [sub], price: { min: null, max: null }, attributes: [] },
        }),
      }),
    });
    const user = userEvent.setup();
    await renderApp(<SearchScreen />, { tokens: memoryTokens(), fetch });

    expect(await screen.findByTestId('search-total')).toHaveTextContent('2 ilan');
    expect(query(calls[0]!.url).category).toBe(TREE[0]!.id);

    await user.press(screen.getByTestId('search-sort'));
    await user.press(screen.getByTestId('sort-priceAsc'));
    await waitFor(() => expect(query(calls.at(-1)!.url).sort).toBe('priceAsc'));

    await user.press(screen.getByTestId('search-filters'));
    const sheet = screen.getByTestId('filter-sheet');
    await user.press(within(sheet).getByTestId(`filter-sub-${sub.id}`));
    await user.type(within(sheet).getByLabelText('En az'), '1.000');
    await user.type(within(sheet).getByLabelText('En çok'), '2.500,50');
    await fireEvent(within(sheet).getByTestId('filter-safe-pay'), 'valueChange', true);
    await user.press(within(sheet).getByTestId('filter-apply'));

    await waitFor(() =>
      expect(query(calls.at(-1)!.url)).toMatchObject({
        category: sub.id,
        priceMin: '100000',
        priceMax: '250050',
        safePay: 'true',
        sort: 'priceAsc',
      }),
    );
    expect(await screen.findByRole('button', { name: 'Süzgeç (2)' })).toBeOnTheScreen();
  });

  it('geçersiz fiyatta uygulamaz; temizle süzgeçleri kaldırır', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ q: 'bisiklet', safePay: 'true' });
    const { fetch, calls } = fakeFetch({
      'GET /v1/search': () => ({ status: 200, body: result([]) }),
    });
    const user = userEvent.setup();
    await renderApp(<SearchScreen />, { tokens: memoryTokens(), fetch });

    expect(await screen.findByTestId('grid-empty')).toBeOnTheScreen();
    await user.press(screen.getByTestId('search-filters'));
    await user.type(screen.getByLabelText('En az'), 'abc');
    expect(screen.getByText('Geçerli bir tutar yaz.')).toBeOnTheScreen();
    expect(screen.getByTestId('filter-apply')).toBeDisabled();

    await user.press(screen.getByTestId('filter-reset'));
    await user.press(screen.getByTestId('filter-apply'));
    await waitFor(() => expect(query(calls.at(-1)!.url)).toEqual({ q: 'bisiklet', size: '24' }));
  });

  it('yazarken öneri gösterir; öneriye dokununca arar', async () => {
    jest.useFakeTimers();
    try {
      jest.mocked(useLocalSearchParams).mockReturnValue({});
      const { fetch, calls } = fakeFetch({
        'GET /v1/search/suggest': () => ({
          status: 200,
          body: {
            categories: [{ id: sub.id, name: 'Sedan', parents: ['Vasıta', 'Otomobil'] }],
            queries: ['iphone 15'],
          },
        }),
        'GET /v1/search': () => ({ status: 200, body: result([card(1)]) }),
      });
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      await renderApp(<SearchScreen />, { tokens: memoryTokens(), fetch });

      await user.type(screen.getByTestId('search-input'), 'iph');
      await jest.advanceTimersByTimeAsync(300);
      expect(await screen.findByText('Vasıta › Otomobil')).toBeOnTheScreen();
      await user.press(await screen.findByRole('button', { name: 'iphone 15' }));

      await waitFor(() => expect(query(calls.at(-1)!.url).q).toBe('iphone 15'));
      expect(query(calls.find((c) => c.url.startsWith('/v1/search/suggest'))!.url).q).toBe('iph');
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('Arama önerisi', () => {
  it('kategori önerisine dokununca kelimeyi bırakıp kategoride arar', async () => {
    jest.useFakeTimers();
    try {
      jest.mocked(useLocalSearchParams).mockReturnValue({});
      const id = '55555555-5555-4555-8555-555555555555';
      const { fetch, calls } = fakeFetch({
        'GET /v1/search/suggest': () => ({
          status: 200,
          body: { categories: [{ id, name: 'Cep Telefonu' }], queries: [] },
        }),
        'GET /v1/search': () => ({ status: 200, body: result([card(1)]) }),
      });
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      await renderApp(<SearchScreen />, { tokens: memoryTokens(), fetch });

      await user.type(screen.getByTestId('search-input'), 'cep');
      await jest.advanceTimersByTimeAsync(300);
      await user.press(await screen.findByRole('button', { name: 'Cep Telefonu kategorisinde' }));

      await waitFor(() => expect(query(calls.at(-1)!.url)).toEqual({ category: id, size: '24' }));
      expect(screen.getByTestId('search-input')).toHaveDisplayValue('');
    } finally {
      jest.useRealTimers();
    }
  });
});

const LISTING: PublicListing = {
  id: '44444444-4444-4444-8444-444444444444',
  slug: 'temiz-bisiklet',
  status: 'ACTIVE',
  title: 'Temiz bisiklet',
  description: 'Az kullanıldı.',
  originalLocale: 'tr',
  category: { id: 'c', listingType: 'PHYSICAL', path: [{ id: 'c', name: 'Bisiklet' }] },
  attributes: [
    { key: 'km', type: 'NUMBER', name: 'Kilometre', unit: 'km', value: 1200, label: null },
    { key: 'brand', type: 'SELECT', name: 'Marka', unit: null, value: 'bianchi', label: 'Bianchi' },
  ],
  price: { amountMinor: 900_00, currency: 'TRY' },
  previousPrice: { amountMinor: 1_000_00, currency: 'TRY' },
  negotiable: true,
  swap: false,
  safePayment: true,
  deposit: null,
  location: {
    path: [
      { id: 'p1', name: 'İstanbul' },
      { id: 'p2', name: 'Kadıköy' },
    ],
    neighborhood: 'Moda',
  },
  seller: {
    id: 's1',
    displayName: 'Mehmet',
    avatarUrl: null,
    type: 'BUSINESS',
    memberSince: '2025-01-10T10:00:00.000Z',
    badges: [],
    stats: { rating: 4.5, reviewCount: 12 },
  },
  photos: [
    {
      id: 'f1',
      thumb: 'https://cdn.test/1t',
      medium: 'https://cdn.test/1m',
      large: 'https://cdn.test/1l',
      width: 800,
      height: 600,
    },
    {
      id: 'f2',
      thumb: 'https://cdn.test/2t',
      medium: 'https://cdn.test/2m',
      large: 'https://cdn.test/2l',
      width: 800,
      height: 600,
    },
  ],
  publishedAt: '2026-12-01T10:00:00.000Z',
};

describe('İlan ayrıntısı', () => {
  it('ilanı, fiyat düşüşünü, özellikleri ve satıcıyı gösterir; sitede açar ve paylaşır', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: LISTING.id });
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    const { fetch } = fakeFetch({
      [`GET /v1/listings/${LISTING.id}`]: () => ({ status: 200, body: LISTING }),
      [`GET /v1/listings/${LISTING.id}/similar`]: () => ({ status: 200, body: [card(5)] }),
    });
    const user = userEvent.setup();
    await renderApp(<ListingScreen />, { tokens: memoryTokens(), fetch });

    expect(await screen.findByText('Temiz bisiklet')).toBeOnTheScreen();
    expect(screen.getByTestId('listing-price')).toHaveTextContent(/900/);
    expect(screen.getByText('Fiyatı düştü')).toBeOnTheScreen();
    expect(screen.getByText('Güvenli Öde')).toBeOnTheScreen();
    // Dört basamakta binlik ayırıcı yok (`useGrouping: 'min2'`).
    expect(screen.getByText('1200 km')).toBeOnTheScreen();
    expect(screen.getByText('Bianchi')).toBeOnTheScreen();
    expect(screen.getByTestId('listing-place')).toHaveTextContent('Moda, Kadıköy, İstanbul');
    expect(
      screen.getByText(
        /Kurumsal satıcı · 10\.01\.2025 tarihinden beri üye · 4,5 puan \(12 yorum\)/,
      ),
    ).toBeOnTheScreen();
    expect(screen.getByText('İlan 5')).toBeOnTheScreen();
    expect(screen.getByText('1 / 2')).toBeOnTheScreen();

    await user.press(screen.getByTestId('listing-open-site'));
    expect(openBrowserAsync).toHaveBeenCalledWith(
      `http://tr.localhost:3000/tr/ilan/temiz-bisiklet-${LISTING.id}`,
    );
    await user.press(screen.getByTestId('listing-share'));
    expect(share).toHaveBeenCalledWith(
      expect.objectContaining({ url: expect.stringContaining(LISTING.id) }),
    );
  });

  it('dijital ilanda teslim süresi, stok ve bilgi kutucukları', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: LISTING.id });
    const { fetch } = fakeFetch({
      [`GET /v1/listings/${LISTING.id}`]: () => ({
        status: 200,
        body: {
          ...LISTING,
          category: { id: 'e', listingType: 'DIGITAL', path: [{ id: 'e', name: 'E-pin' }] },
          attributes: [
            {
              key: 'game',
              type: 'SELECT',
              name: 'Oyun',
              unit: null,
              value: 'valorant',
              label: 'Valorant',
            },
          ],
          deliveryTime: { instant: true, medianSeconds: 240 },
          digitalStock: 3,
        },
      }),
      [`GET /v1/listings/${LISTING.id}/similar`]: () => ({
        status: 200,
        body: [
          card(6, {
            game: { value: 'pubg', name: 'PUBG', imageUrl: null },
            deliveryTime: { instant: false, medianSeconds: 7200 },
          }),
        ],
      }),
    });
    await renderApp(<ListingScreen />, { tokens: memoryTokens(), fetch });

    expect(await screen.findByText('Anında teslim')).toBeOnTheScreen();
    expect(screen.getByText('Genelde teslim: 4 dk')).toBeOnTheScreen();
    expect(screen.getByTestId('listing-digital-stock')).toHaveTextContent('Stokta 3 adet');
    expect(within(screen.getByTestId('listing-tile-game')).getByText('Valorant')).toBeOnTheScreen();
    // Benzer ilan kartı: fotoğraf yoksa oyunun adı, elle teslimde yalnızca süre.
    expect(screen.getByText('PUBG')).toBeOnTheScreen();
    expect(screen.getByText('Genelde teslim: 2 saat')).toBeOnTheScreen();
  });

  it('dijital stok bitince satın alma düğmesi yok', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: LISTING.id });
    const { fetch } = fakeFetch({
      [`GET /v1/listings/${LISTING.id}`]: () => ({
        status: 200,
        body: {
          ...LISTING,
          category: { id: 'e', listingType: 'DIGITAL', path: [{ id: 'e', name: 'E-pin' }] },
          delivery: ['DIGITAL'],
          digitalStock: 0,
        },
      }),
    });
    await renderApp(<ListingScreen />, { tokens: memoryTokens(), fetch });

    expect(await screen.findByText('Şu an stokta yok')).toBeOnTheScreen();
    expect(screen.queryByTestId('listing-buy')).not.toBeOnTheScreen();
  });

  it('oturum yokken kalp giriş ekranını açar', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: LISTING.id });
    const { fetch } = fakeFetch({
      [`GET /v1/listings/${LISTING.id}`]: () => ({
        status: 200,
        body: { ...LISTING, status: 'SOLD' },
      }),
    });
    await renderApp(<ListingScreen />, { tokens: memoryTokens(), fetch });

    expect(await screen.findByTestId('listing-inactive')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByTestId(`favorite-${LISTING.id}`));
    expect(router.push).toHaveBeenCalledWith('/login');
  });

  it('bulunamayan ilanda uyarır', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: 'yok' });
    const { fetch } = fakeFetch({});
    await renderApp(<ListingScreen />, { tokens: memoryTokens(), fetch });
    expect(
      await screen.findByText('Bu ilan bulunamadı veya yayından kaldırıldı.'),
    ).toBeOnTheScreen();
  });
});

describe('Favorilerim', () => {
  it('favorileri listeler; kalbe dokunulunca listeden düşer', async () => {
    const { fetch } = fakeFetch({
      'GET /v1/me': () => ({ status: 200, body: ME }),
      'GET /v1/me/favorites': () => ({
        status: 200,
        body: {
          items: [
            { id: 'f1', listingId: card(1).id, priceAtSave: null, listing: card(1) },
            { id: 'f2', listingId: card(2).id, priceAtSave: null, listing: null },
          ],
          nextCursor: null,
        },
      }),
      [`DELETE /v1/me/favorites/${card(1).id}`]: () => ({ status: 204 }),
    });
    await renderApp(<FavoritesScreen />, { tokens: memoryTokens(SESSION), fetch });

    expect(await screen.findByText('İlan 1')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByTestId(`favorite-${card(1).id}`));
    await waitFor(() => expect(screen.queryByText('İlan 1')).not.toBeOnTheScreen());
    expect(screen.getByTestId('grid-empty')).toBeOnTheScreen();
  });
});

describe('Süzgeç: kategori alanları', () => {
  const FUELS = Array.from({ length: 10 }, (_, i) => `yakit${i + 1}`);
  const facets = (brand: boolean): FacetView[] => [
    {
      key: 'brand',
      type: 'SELECT',
      name: 'Marka',
      unit: null,
      dependsOn: null,
      buckets: [
        { value: 'renault', label: 'Renault', count: 3 },
        { value: 'fiat', label: 'Fiat', count: 2 },
      ],
    },
    {
      key: 'model',
      type: 'SELECT',
      name: 'Model',
      unit: null,
      dependsOn: 'brand',
      buckets: brand ? [{ value: 'clio', label: 'Clio', count: 3 }] : [],
    },
    {
      key: 'km',
      type: 'NUMBER',
      name: 'Kilometre',
      unit: 'km',
      dependsOn: null,
      min: 0,
      max: 300000,
    },
    {
      key: 'damage',
      type: 'BOOLEAN',
      name: 'Hasar kaydı',
      unit: null,
      dependsOn: null,
      buckets: [
        { value: 'true', label: null, count: 1 },
        { value: 'false', label: null, count: 4 },
      ],
    },
    {
      key: 'fuel',
      type: 'SELECT',
      name: 'Yakıt',
      unit: null,
      dependsOn: null,
      buckets: FUELS.map((value) => ({ value, label: null, count: 1 })),
    },
  ];

  it('seçimli, bağımlı, sayı ve evet/hayır alanlarını uygular; sonuç sayısını önizler', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({
      category: TREE[0]!.id,
      categoryName: 'Vasıta',
    });
    const { fetch, calls } = fakeFetch({
      'GET /v1/search': (call) => {
        const params = query(call.url);
        return {
          status: 200,
          body: result([card(1)], {
            total: { value: params.size === '1' ? 3 : 1, exact: true },
            facets: {
              categories: [],
              price: { min: null, max: null },
              attributes: facets(Boolean(params['a.brand'])),
            },
          }),
        };
      },
    });
    const user = userEvent.setup();
    await renderApp(<SearchScreen />, { tokens: memoryTokens(), fetch });
    expect(await screen.findByText('İlan 1')).toBeOnTheScreen();

    await user.press(screen.getByTestId('search-filters'));
    expect(screen.getByText('Kilometre (km)')).toBeOnTheScreen();
    expect(screen.queryByTestId('filter-attr-model')).toBeNull();

    await user.press(screen.getByTestId('filter-attr-brand-renault'));
    expect(await screen.findByTestId('filter-attr-model-clio')).toBeOnTheScreen();
    await user.press(screen.getByTestId('filter-attr-model-clio'));
    await user.press(screen.getByTestId('filter-attr-damage-false'));

    expect(screen.queryByTestId('filter-attr-fuel-yakit10')).toBeNull();
    await user.press(screen.getByText('Tümünü göster (10)'));
    // Uzun listede arama: harf ve alfabe farkı önemsiz.
    await user.type(screen.getByTestId('filter-attr-fuel-search'), 'YAKIT10');
    expect(screen.queryByTestId('filter-attr-fuel-yakit3')).toBeNull();
    await user.press(screen.getByTestId('filter-attr-fuel-yakit10'));

    await user.type(screen.getByTestId('filter-attr-km-min'), '10.000');
    await user.type(screen.getByTestId('filter-attr-km-max'), '5');
    expect(screen.getByText('Geçerli bir aralık yaz.')).toBeOnTheScreen();
    expect(screen.getByTestId('filter-apply')).toBeDisabled();
    await user.clear(screen.getByTestId('filter-attr-km-max'));

    await waitFor(() =>
      expect(query(calls.at(-1)!.url)).toMatchObject({
        size: '1',
        'a.brand': 'renault',
        'a.km.min': '10000',
      }),
    );
    expect(await screen.findByText('3 ilanı göster')).toBeOnTheScreen();

    await user.press(screen.getByTestId('filter-apply'));
    await waitFor(() =>
      expect(query(calls.at(-1)!.url)).toMatchObject({
        category: TREE[0]!.id,
        'a.brand': 'renault',
        'a.model': 'clio',
        'a.damage': 'false',
        'a.fuel': 'yakit10',
        'a.km.min': '10000',
        size: '24',
      }),
    );
    expect(await screen.findByRole('button', { name: 'Süzgeç (5)' })).toBeOnTheScreen();

    // Marka bırakılınca model de düşer.
    await user.press(screen.getByTestId('search-filters'));
    await user.press(screen.getByTestId('filter-attr-brand-renault'));
    expect(screen.queryByTestId('filter-attr-model')).toBeNull();
  });
});

describe('Süzgeç: konum', () => {
  const ISTANBUL: PlaceView = {
    id: '55555555-5555-4555-8555-555555555555',
    code: '34',
    level: 1,
    name: 'İstanbul',
    lat: 41,
    lng: 29,
  };
  const KADIKOY: PlaceView = {
    ...ISTANBUL,
    id: '66666666-6666-4666-8666-666666666666',
    code: '3401',
    level: 2,
    name: 'Kadıköy',
  };
  const routes = () =>
    fakeFetch({
      'GET /v1/search': () => ({ status: 200, body: result([card(1)]) }),
      'GET /v1/places': (call) => ({
        status: 200,
        body: call.url.includes('parent=') ? [KADIKOY] : [ISTANBUL],
      }),
    });

  beforeEach(() => clearPlaceCache());

  it('konumumu kullan: izin dokununca istenir; yarıçap ve en yakın sıralaması uygulanır', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ q: 'bisiklet' });
    const { fetch, calls } = routes();
    const user = userEvent.setup();
    await renderApp(<SearchScreen />, { tokens: memoryTokens(), fetch });
    expect(await screen.findByText('İlan 1')).toBeOnTheScreen();
    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();

    await user.press(screen.getByTestId('search-sort'));
    expect(screen.queryByTestId('sort-nearest')).toBeNull();
    await user.press(screen.getByText('Kapat'));

    await user.press(screen.getByTestId('search-filters'));
    await user.press(screen.getByTestId('filter-location'));
    expect(await screen.findByText('Konumum  ✕')).toBeOnTheScreen();
    await user.press(screen.getByTestId('filter-radius-10'));
    await user.press(screen.getByTestId('filter-apply'));
    await waitFor(() =>
      expect(query(calls.at(-1)!.url)).toMatchObject({ near: '40.99,29.03', radiusKm: '10' }),
    );

    await user.press(screen.getByTestId('search-sort'));
    await user.press(screen.getByTestId('sort-nearest'));
    await waitFor(() => expect(query(calls.at(-1)!.url).sort).toBe('nearest'));
  });

  it('izin kapalıysa ayarları önerir; il ve ilçe seçilerek aranır', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({});
    jest
      .mocked(Location.requestForegroundPermissionsAsync)
      .mockResolvedValueOnce({ status: 'denied', canAskAgain: false } as never);
    const { fetch, calls } = routes();
    const user = userEvent.setup();
    await renderApp(<SearchScreen />, { tokens: memoryTokens(), fetch });
    await user.press(screen.getByTestId('search-filters'));
    await user.press(screen.getByTestId('filter-location'));
    expect(await screen.findByTestId('location-problem')).toHaveTextContent(/Konum izni kapalı/);
    expect(screen.getByTestId('location-settings')).toBeOnTheScreen();

    await user.press(screen.getByTestId('filter-place'));
    await user.press(await screen.findByTestId('place-34'));
    expect(await screen.findByTestId('place-all')).toHaveTextContent('Tüm İstanbul');
    await user.press(await screen.findByTestId('place-3401'));
    expect(screen.getByText('Kadıköy, İstanbul  ✕')).toBeOnTheScreen();
    await user.press(screen.getByTestId('filter-apply'));
    await waitFor(() => expect(query(calls.at(-1)!.url).place).toBe(KADIKOY.id));
    expect(query(calls.at(-1)!.url).near).toBeUndefined();
  });
});

describe('Yakınımdakiler', () => {
  it("Keşfet'ten arama ekranına konum isteğiyle gider", async () => {
    const { fetch } = fakeFetch({
      'GET /v1/categories': () => ({ status: 200, body: TREE }),
      'GET /v1/search/showcase': () => ({ status: 200, body: { items: [] } }),
      'GET /v1/search': () => ({ status: 200, body: result([]) }),
    });
    await renderApp(<DiscoverTab />, { tokens: memoryTokens(), fetch });
    await userEvent.setup().press(await screen.findByTestId('discover-nearby'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/search', params: { nearby: '1' } });
    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  });

  it('konum gelince en yakın sıralamasıyla arar; konum gelmeden istek gitmez', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ nearby: '1' });
    const { fetch, calls } = fakeFetch({
      'GET /v1/search': () => ({ status: 200, body: result([card(1)]) }),
    });
    await renderApp(<SearchScreen />, { tokens: memoryTokens(), fetch });
    expect(await screen.findByText('İlan 1')).toBeOnTheScreen();
    const searches = calls.filter((c) => c.url.startsWith('/v1/search?'));
    expect(searches).toHaveLength(1);
    expect(query(searches[0]!.url)).toMatchObject({
      near: '40.99,29.03',
      radiusKm: '25',
      sort: 'nearest',
    });
  });

  it('izin verilmezse süzgeç sayfası il/ilçe önerisiyle açılır', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ nearby: '1' });
    jest
      .mocked(Location.requestForegroundPermissionsAsync)
      .mockResolvedValueOnce({ status: 'denied', canAskAgain: true } as never);
    const { fetch, calls } = fakeFetch({
      'GET /v1/search': () => ({ status: 200, body: result([card(1)]) }),
    });
    await renderApp(<SearchScreen />, { tokens: memoryTokens(), fetch });
    expect(await screen.findByTestId('location-problem')).toHaveTextContent(/Konum izni verilmedi/);
    expect(screen.getByTestId('filter-place')).toBeOnTheScreen();
    const first = calls.find((c) => c.url.startsWith('/v1/search?') && !c.url.includes('size=1'));
    expect(query(first!.url).sort).toBeUndefined();
  });
});
