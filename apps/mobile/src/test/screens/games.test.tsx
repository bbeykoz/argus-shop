import { act, screen, userEvent, waitFor, within } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import DiscoverTab from '../../app/(tabs)/index';
import CategoryScreen from '../../app/category/[id]';
import GameScreen from '../../app/game/[value]';
import GamesScreen from '../../app/games';
import type { CategoryNode, FacetView, GameItem } from '../../lib/api/listing-types';
import { clearCategoryCache } from '../../lib/catalog';
import { card, result } from '../cards';
import { fakeFetch, memoryTokens } from '../fakes';
import { renderApp } from '../render';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Stack: { Screen: () => null },
}));

const game = (value: string, name: string, extra: Partial<GameItem> = {}): GameItem => ({
  value,
  name,
  imageUrl: null,
  count: 0,
  isNew: false,
  isPopular: false,
  accountsBanned: false,
  ...extra,
});
const GAMES = [
  game('league-of-legends', 'League of Legends', { count: 8, isPopular: true }),
  game('valorant', 'Valorant', {
    count: 12,
    isPopular: true,
    isNew: true,
    imageUrl: 'https://cdn.example.com/valorant.webp',
  }),
  game('zula', 'Zula', { count: 1 }),
];

const DIGITAL = '44444444-4444-4444-8444-444444444444';
const EPIN = '55555555-5555-4555-8555-555555555555';
const ACCOUNT = '66666666-6666-4666-8666-666666666666';
const node = (
  id: string,
  key: string,
  name: string,
  children: CategoryNode[] = [],
): CategoryNode => ({ id, key, name, slug: key, listingType: 'DIGITAL', icon: null, children });
const TREE = [
  node(DIGITAL, 'digital', 'Dijital Ürünler', [
    node(EPIN, 'digital.epin', 'E-Pin'),
    node(ACCOUNT, 'digital.gameAccount', 'Oyun Hesabı'),
  ]),
];
const DELIVERY: FacetView = {
  key: 'deliveryType',
  type: 'SELECT',
  name: 'Teslimat',
  unit: null,
  dependsOn: null,
  buckets: [{ value: 'instant', label: 'Anında', count: 3 }],
};
const query = (url: string) => Object.fromEntries(new URL(`https://x${url}`).searchParams);

const routes = {
  'GET /v1/games': () => ({ status: 200, body: { items: GAMES } }),
  'GET /v1/categories': () => ({ status: 200, body: TREE }),
};

beforeEach(() => {
  jest.clearAllMocks();
  clearCategoryCache();
});

describe('Tüm Oyunlar', () => {
  it('karoları sayılarıyla gösterir; yazınca süzülür; karo oyunun sayfasını açar', async () => {
    const { fetch } = fakeFetch(routes);
    const user = userEvent.setup();
    await renderApp(<GamesScreen />, { tokens: memoryTokens(), fetch });

    const valorant = await screen.findByTestId('game-tile-valorant');
    expect(valorant).toHaveAccessibleName('Valorant, Yeni, 12 ilan');
    // Yüklenmiş afiş varsa o, yoksa oyunun renginde karo.
    expect(within(valorant).getByTestId('game-poster-valorant')).toBeOnTheScreen();
    expect(screen.getByTestId('game-art-zula')).toBeOnTheScreen();

    await user.type(screen.getByTestId('games-search'), 'lol');
    expect(screen.queryByTestId('game-tile-zula')).toBeNull();
    await user.press(screen.getByTestId('game-tile-league-of-legends'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/game/[value]',
      params: { value: 'league-of-legends' },
    });

    await user.clear(screen.getByTestId('games-search'));
    await user.type(screen.getByTestId('games-search'), 'yokoyun');
    expect(screen.getByTestId('games-none')).toHaveTextContent(/yokoyun/);
  });

  it('liste gelmezse yeniden denetir', async () => {
    let fail = true;
    const { fetch } = fakeFetch({
      'GET /v1/games': () =>
        fail
          ? { status: 503, body: { code: 'x', message: 'Liste açılamadı' } }
          : { status: 200, body: { items: GAMES } },
    });
    await renderApp(<GamesScreen />, { tokens: memoryTokens(), fetch });
    expect(await screen.findByText('Liste açılamadı')).toBeOnTheScreen();
    fail = false;
    await userEvent.setup().press(screen.getByRole('button', { name: 'Tekrar dene' }));
    expect(await screen.findByTestId('game-tile-zula')).toBeOnTheScreen();
  });
});

describe('Oyun sayfası', () => {
  const total = (value: number) => ({ value, exact: true });
  const facets = {
    categories: [
      { id: EPIN, name: 'E-Pin', slug: 'e-pin', count: 9 },
      { id: ACCOUNT, name: 'Oyun Hesabı', slug: 'oyun-hesabi', count: 3 },
    ],
    price: { min: null, max: null },
    attributes: [DELIVERY],
  };

  it('oyunun ilanlarını, sayılı türleri ve anında teslimi gösterir', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ value: 'valorant' });
    const { fetch, calls } = fakeFetch({
      ...routes,
      'GET /v1/search': () => ({
        status: 200,
        body: result([card(1)], { total: total(12), facets }),
      }),
    });
    const user = userEvent.setup();
    await renderApp(<GameScreen />, { tokens: memoryTokens(), fetch });
    const searches = () =>
      calls.filter((c) => c.url.startsWith('/v1/search?')).map((c) => query(c.url));

    expect(await screen.findByText('Valorant')).toBeOnTheScreen();
    expect(await screen.findByTestId('game-total')).toHaveTextContent('12 ilan');
    expect(searches()[0]).toMatchObject({ category: DIGITAL, 'a.game': 'valorant' });

    await user.press(screen.getByTestId(`game-type-${EPIN}`));
    expect(screen.getByText('E-Pin (9)')).toBeOnTheScreen();
    await waitFor(() =>
      expect(searches().at(-1)).toMatchObject({ category: EPIN, 'a.game': 'valorant' }),
    );
    await user.press(await screen.findByTestId('game-instant'));
    await waitFor(() =>
      expect(searches().at(-1)).toMatchObject({ category: EPIN, 'a.deliveryType': 'instant' }),
    );

    await user.press(screen.getByTestId('game-filters'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/search',
      params: {
        category: EPIN,
        categoryName: 'E-Pin',
        sort: 'newest',
        'a.game': 'valorant',
        'a.deliveryType': 'instant',
      },
    });
  });

  it('tür değişince anında teslim kapanır: bazı türlerde bu süzgeç yoktur', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ value: 'valorant' });
    const { fetch, calls } = fakeFetch({
      ...routes,
      'GET /v1/search': (call) => ({
        status: 200,
        body: result([card(1)], {
          total: total(12),
          facets: query(call.url).category === ACCOUNT ? { ...facets, attributes: [] } : facets,
        }),
      }),
    });
    const user = userEvent.setup();
    await renderApp(<GameScreen />, { tokens: memoryTokens(), fetch });
    await user.press(await screen.findByTestId('game-instant'));
    await user.press(await screen.findByTestId(`game-type-${ACCOUNT}`));
    await waitFor(() => {
      const last = query(calls.filter((c) => c.url.startsWith('/v1/search?')).at(-1)!.url);
      expect(last.category).toBe(ACCOUNT);
      expect(last['a.deliveryType']).toBeUndefined();
    });
    await waitFor(() => expect(screen.queryByTestId('game-instant')).toBeNull());
  });

  it('hesap satışı yasak oyunda hesap türü yok; öne çıkan ilan bantta', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ value: 'zula' });
    const { fetch } = fakeFetch({
      ...routes,
      'GET /v1/games': () => ({
        status: 200,
        body: { items: [game('zula', 'Zula', { count: 12, accountsBanned: true })] },
      }),
      'GET /v1/search': () => ({
        status: 200,
        body: result([card(1)], { facets, promoted: [card(9)] }),
      }),
    });
    await renderApp(<GameScreen />, { tokens: memoryTokens(), fetch });
    expect(await screen.findByTestId(`game-type-${EPIN}`)).toBeOnTheScreen();
    expect(screen.queryByTestId(`game-type-${ACCOUNT}`)).toBeNull();
    expect(within(screen.getByTestId('search-promoted')).getByText('İlan 9')).toBeOnTheScreen();
  });

  it('oyun listesi gelmezse ad karttan; yenileyince başlık tamamlanır', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ value: 'valorant' });
    let fail = true;
    const { fetch } = fakeFetch({
      ...routes,
      'GET /v1/games': () =>
        fail
          ? { status: 503, body: { code: 'x', message: 'yok' } }
          : { status: 200, body: { items: GAMES } },
      'GET /v1/search': () => ({
        status: 200,
        body: result([card(1, { game: { value: 'valorant', name: 'Valorant', imageUrl: null } })], {
          facets,
        }),
      }),
    });
    await renderApp(<GameScreen />, { tokens: memoryTokens(), fetch });
    expect(await screen.findByRole('header', { name: 'Valorant' })).toBeOnTheScreen();
    expect(screen.queryByTestId('game-poster-valorant')).toBeNull();
    fail = false;
    await act(async () => {
      screen.getByTestId('game-screen').props.refreshControl.props.onRefresh();
    });
    expect(await screen.findByTestId('game-poster-valorant')).toBeOnTheScreen();
  });

  it('kategoriler gelmezse hata gösterir', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ value: 'valorant' });
    const { fetch } = fakeFetch({});
    await renderApp(<GameScreen />, { tokens: memoryTokens(), fetch });
    expect(await screen.findByTestId('game-error')).toBeOnTheScreen();
  });
});

describe('oyunlara giriş', () => {
  it('yenileme başarısız olunca oyun şeridi kalır', async () => {
    let fail = false;
    const { fetch, calls } = fakeFetch({
      ...routes,
      'GET /v1/games': () =>
        fail
          ? { status: 503, body: { code: 'x', message: 'yok' } }
          : { status: 200, body: { items: GAMES } },
      'GET /v1/search': () => ({ status: 200, body: result([card(1)]) }),
    });
    await renderApp(<DiscoverTab />, { tokens: memoryTokens(), fetch });
    await screen.findByTestId('discover-games');
    fail = true;
    await act(async () => {
      screen.getByTestId('tab-screen-discover').props.refreshControl.props.onRefresh();
    });
    await waitFor(() => expect(calls.filter((c) => c.url === '/v1/games')).toHaveLength(2));
    expect(screen.getByTestId('discover-games')).toBeOnTheScreen();
  });

  it('Keşfet popüler oyunları ve Tüm Oyunlar düğmesini gösterir', async () => {
    const { fetch } = fakeFetch({
      ...routes,
      'GET /v1/search': () => ({ status: 200, body: result([card(1)]) }),
    });
    const user = userEvent.setup();
    await renderApp(<DiscoverTab />, { tokens: memoryTokens(), fetch });
    const strip = await screen.findByTestId('discover-games');
    expect(within(strip).getByTestId('game-tile-valorant')).toBeOnTheScreen();
    expect(within(strip).queryByTestId('game-tile-zula')).toBeNull();
    await user.press(screen.getByTestId('discover-games-all'));
    expect(router.push).toHaveBeenCalledWith('/games');
  });

  it('dijital kategoride Tüm Oyunlar düğmesi var', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: DIGITAL });
    const { fetch } = fakeFetch(routes);
    await renderApp(<CategoryScreen />, { tokens: memoryTokens(), fetch });
    await userEvent.setup().press(await screen.findByTestId('category-games'));
    expect(router.push).toHaveBeenCalledWith('/games');
  });
});
