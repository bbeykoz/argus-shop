import { fireEvent, screen, userEvent, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Alert } from 'react-native';
import DiscoverTab from '../../app/(tabs)/index';
import ListingScreen from '../../app/listing/[id]';
import SavedSearchesScreen from '../../app/saved-searches';
import SearchScreen from '../../app/search';
import StoreScreen from '../../app/store/[slug]';
import UserProfileScreen from '../../app/user/[id]';
import type { PublicProfile, PublicStore, SavedSearch } from '../../lib/api/profile-types';
import { clearCategoryCache } from '../../lib/catalog';
import { recentCardOf, RecentlyViewedProvider } from '../../lib/recently-viewed';
import { card, result } from '../cards';
import { fakeFetch, memoryTokens, SESSION } from '../fakes';
import { LISTING, memoryRecentStore } from '../recent';
import { ME, renderApp } from '../render';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Stack: { Screen: () => null },
}));

const SELLER = 'tr_0193a5b2-7c1e-7f00-8a00-0000000000a1';

const PROFILE: PublicProfile = {
  id: SELLER,
  displayName: 'Mehmet',
  bio: 'Bisiklet tamircisi',
  avatarUrl: null,
  type: 'BUSINESS',
  memberSince: '2025-01-10T10:00:00.000Z',
  badges: ['phoneVerified'],
  trustScore: 72,
  stats: { windowDays: 90, completedSales: 3, rating: 4.5, reviewCount: 12 },
  presence: { online: true, lastSeenAt: null },
  store: { slug: 'mehmet-bisiklet', name: 'Mehmet Bisiklet' },
};

const STORE: PublicStore = {
  slug: 'mehmet-bisiklet',
  name: 'Mehmet Bisiklet',
  about: 'Kadıköy dükkânı',
  city: 'İstanbul',
  logoUrl: null,
  coverUrl: null,
  sellerId: SELLER,
  categories: ['vehicles'],
  since: '2026-03-01T10:00:00.000Z',
};

const listings = (call: { url: string }) =>
  call.url.includes('cursor=c2')
    ? { status: 200, body: { items: [card(3)], nextCursor: null } }
    : { status: 200, body: { items: [card(1), card(2)], nextCursor: 'c2' } };

beforeEach(() => {
  jest.clearAllMocks();
  clearCategoryCache();
});

describe('Satıcı profili', () => {
  it('güven puanı, puan, rozet ve ilanları; mağazaya gider; sona gelince sonraki sayfa', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: SELLER });
    const { fetch } = fakeFetch({
      [`GET /v1/users/${SELLER}`]: () => ({ status: 200, body: PROFILE }),
      [`GET /v1/users/${SELLER}/listings`]: listings,
    });
    const user = userEvent.setup();
    await renderApp(<UserProfileScreen />, { tokens: memoryTokens(), fetch });

    expect(await screen.findByText('İlan 1')).toBeOnTheScreen();
    expect(screen.getByTestId('profile-trust')).toHaveTextContent('72');
    expect(screen.getByTestId('profile-rating')).toHaveTextContent('4,5 puan (12 yorum)');
    expect(screen.getByTestId('profile-badges')).toHaveTextContent('Telefon onaylı');
    expect(screen.getByTestId('profile-presence')).toHaveTextContent('Çevrimiçi');
    expect(screen.getByText('Kurumsal satıcı')).toBeOnTheScreen();

    await fireEvent(screen.getByTestId('profile-screen'), 'onEndReached');
    expect(await screen.findByText('İlan 3')).toBeOnTheScreen();

    await user.press(screen.getByTestId('profile-store'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/store/[slug]',
      params: { slug: 'mehmet-bisiklet' },
    });
  });

  it('geçersiz kimlikte API sorulmaz', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: '../x' });
    const { fetch, calls } = fakeFetch({});
    await renderApp(<UserProfileScreen />, { tokens: memoryTokens(), fetch });
    expect(await screen.findByTestId('profile-error')).toHaveTextContent(
      'Bu kullanıcı bulunamadı.',
    );
    expect(calls).toHaveLength(0);
  });
});

describe('Mağaza', () => {
  it('mağaza bilgisi ve ilanları; satıcı profiline gider', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ slug: 'mehmet-bisiklet' });
    const { fetch } = fakeFetch({
      'GET /v1/stores/mehmet-bisiklet': () => ({ status: 200, body: STORE }),
      [`GET /v1/users/${SELLER}/listings`]: listings,
    });
    const user = userEvent.setup();
    await renderApp(<StoreScreen />, { tokens: memoryTokens(), fetch });

    expect(await screen.findByText('İlan 2')).toBeOnTheScreen();
    expect(screen.getByText('Mehmet Bisiklet')).toBeOnTheScreen();
    expect(screen.getByText('İstanbul · 01.03.2026 tarihinden beri mağaza')).toBeOnTheScreen();
    expect(screen.getByTestId('store-categories')).toHaveTextContent('Vasıta');
    await user.press(screen.getByTestId('store-seller'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/user/[id]', params: { id: SELLER } });
  });

  it('kapalı mağazada uyarır; geçersiz adres API’ye gitmez', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ slug: 'yok-boyle' });
    const { fetch } = fakeFetch({});
    await renderApp(<StoreScreen />, { tokens: memoryTokens(), fetch });
    expect(await screen.findByTestId('store-error')).toHaveTextContent(
      'Bu mağaza bulunamadı veya şu anda kapalı.',
    );

    jest.mocked(useLocalSearchParams).mockReturnValue({ slug: '../x' });
    const second = fakeFetch({});
    await renderApp(<StoreScreen />, { tokens: memoryTokens(), fetch: second.fetch });
    expect(await screen.findByTestId('store-error')).toBeOnTheScreen();
    expect(second.calls).toHaveLength(0);
  });
});

describe('İlan → satıcı ve son gezilenler', () => {
  it('satıcı adı profile, mağaza düğmesi mağazaya gider; ilan son gezilenlere yazılır', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: LISTING.id });
    const { store, data } = memoryRecentStore();
    const { fetch } = fakeFetch({
      [`GET /v1/listings/${LISTING.id}`]: () => ({
        status: 200,
        body: { ...LISTING, seller: { ...LISTING.seller, id: SELLER, store: PROFILE.store } },
      }),
      [`GET /v1/listings/${LISTING.id}/similar`]: () => ({ status: 200, body: [] }),
    });
    const user = userEvent.setup();
    await renderApp(
      <RecentlyViewedProvider store={store}>
        <ListingScreen />
      </RecentlyViewedProvider>,
      { tokens: memoryTokens(), fetch },
    );

    await user.press(await screen.findByTestId('listing-seller'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/user/[id]', params: { id: SELLER } });
    await user.press(screen.getByTestId('listing-seller-store'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/store/[slug]',
      params: { slug: 'mehmet-bisiklet' },
    });
    await waitFor(() => expect(JSON.parse(data.TR ?? '[]')).toHaveLength(1));
  });

  it("Keşfet'te son gezilenler şeridi; temizlenince kaybolur", async () => {
    const { store } = memoryRecentStore({ TR: JSON.stringify([recentCardOf(LISTING)]) });
    const { fetch } = fakeFetch({
      'GET /v1/categories': () => ({ status: 200, body: [] }),
      'GET /v1/search/showcase': () => ({ status: 200, body: { items: [] } }),
      'GET /v1/search': () => ({ status: 200, body: result([card(1)]) }),
    });
    const user = userEvent.setup();
    await renderApp(
      <RecentlyViewedProvider store={store}>
        <DiscoverTab />
      </RecentlyViewedProvider>,
      { tokens: memoryTokens(), fetch },
    );
    expect(await screen.findByTestId('discover-recent')).toBeOnTheScreen();
    expect(screen.getByText('Temiz bisiklet')).toBeOnTheScreen();
    await user.press(screen.getByTestId('discover-recent-clear'));
    expect(screen.queryByTestId('discover-recent')).toBeNull();
  });
});

const SAVED: SavedSearch = {
  id: 'ss1',
  name: 'Ucuz Clio',
  categoryId: '22222222-2222-4222-8222-222222222222',
  category: { id: '22222222-2222-4222-8222-222222222222', name: 'Otomobil', slug: 'otomobil' },
  filters: { q: 'clio', placeId: '33333333-3333-4333-8333-333333333333', sort: 'priceAsc' },
  notify: false,
  createdAt: '2026-12-01T10:00:00.000Z',
};

describe('Kayıtlı aramalar', () => {
  it('listeler; bildirimi açar; aramaya il adıyla gider; siler', async () => {
    const { fetch, calls } = fakeFetch({
      'GET /v1/me': () => ({ status: 200, body: ME }),
      'GET /v1/me/saved-searches': () => ({ status: 200, body: { items: [SAVED] } }),
      'PATCH /v1/me/saved-searches/ss1': () => ({ status: 204 }),
      'DELETE /v1/me/saved-searches/ss1': () => ({ status: 204 }),
      'GET /v1/places/33333333-3333-4333-8333-333333333333/chain': () => ({
        status: 200,
        body: [
          { id: 'p1', name: 'İstanbul' },
          { id: '33333333-3333-4333-8333-333333333333', name: 'Kadıköy' },
        ],
      }),
    });
    const alert = jest.spyOn(Alert, 'alert');
    const user = userEvent.setup();
    await renderApp(<SavedSearchesScreen />, { tokens: memoryTokens(SESSION), fetch });

    expect(await screen.findByText('Ucuz Clio')).toBeOnTheScreen();
    expect(screen.getByText('Otomobil')).toBeOnTheScreen();
    await fireEvent(screen.getByTestId('saved-search-notify-ss1'), 'valueChange', true);
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ notify: true }),
    );

    await user.press(screen.getByTestId('saved-search-open-ss1'));
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith({
        pathname: '/search',
        params: expect.objectContaining({
          q: 'clio',
          category: SAVED.categoryId,
          categoryName: 'Otomobil',
          place: SAVED.filters.placeId,
          placeName: 'Kadıköy',
          sort: 'priceAsc',
        }),
      }),
    );

    await user.press(screen.getByTestId('saved-search-delete-ss1'));
    const buttons = alert.mock.calls[0]![2]!;
    buttons.find((button) => button.style === 'destructive')!.onPress!();
    expect(await screen.findByTestId('saved-searches-empty')).toBeOnTheScreen();
  });

  it('bildirim isteği reddedilirse anahtar geri alınır', async () => {
    const { fetch } = fakeFetch({
      'GET /v1/me': () => ({ status: 200, body: ME }),
      'GET /v1/me/saved-searches': () => ({ status: 200, body: { items: [SAVED] } }),
      'PATCH /v1/me/saved-searches/ss1': () => ({
        status: 409,
        body: { code: 'x', message: 'Bildirim sınırı doldu.' },
      }),
    });
    await renderApp(<SavedSearchesScreen />, { tokens: memoryTokens(SESSION), fetch });
    await fireEvent(await screen.findByTestId('saved-search-notify-ss1'), 'valueChange', true);
    expect(await screen.findByTestId('saved-searches-problem')).toHaveTextContent(
      'Bildirim sınırı doldu.',
    );
    expect(screen.getByTestId('saved-search-notify-ss1')).toHaveProp('value', false);
  });
});

describe('Aramayı kaydet', () => {
  it('önerilen adla kaydeder; konum kaydedilmez', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ q: 'bisiklet', near: '41.01,29.02' });
    const { fetch, calls } = fakeFetch({
      'GET /v1/me': () => ({ status: 200, body: ME }),
      'GET /v1/search': () => ({ status: 200, body: result([card(1)]) }),
      'POST /v1/me/saved-searches': () => ({ status: 201, body: { id: 'ss2' } }),
    });
    const user = userEvent.setup();
    await renderApp(<SearchScreen />, { tokens: memoryTokens(SESSION), fetch });

    await user.press(await screen.findByTestId('search-save'));
    expect(screen.getByTestId('save-search-name')).toHaveProp('value', 'bisiklet');
    expect(
      screen.getByText('Cihaz konumu kaydedilmez; il ve ilçe seçimi kaydedilir.'),
    ).toBeOnTheScreen();
    await user.press(screen.getByTestId('save-search-submit'));
    expect(await screen.findByTestId('save-search-done')).toBeOnTheScreen();
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      name: 'bisiklet',
      categoryId: null,
      filters: { q: 'bisiklet' },
    });
  });

  it('oturum yoksa giriş ister', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ q: 'bisiklet' });
    const { fetch } = fakeFetch({
      'GET /v1/search': () => ({ status: 200, body: result([card(1)]) }),
    });
    const user = userEvent.setup();
    await renderApp(<SearchScreen />, { tokens: memoryTokens(), fetch });
    await user.press(await screen.findByTestId('search-save'));
    expect(screen.getByText('Aramayı kaydetmek için giriş yap.')).toBeOnTheScreen();
  });
});
