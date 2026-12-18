import { screen, userEvent, waitFor } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import { renderRouter } from 'expo-router/testing-library';
import AccountTab from '../../app/(tabs)/account';
import DiscoverTab from '../../app/(tabs)/index';
import TabsLayout from '../../app/(tabs)/_layout';
import MessagesTab from '../../app/(tabs)/messages';
import OrdersTab from '../../app/(tabs)/orders';
import PostTab from '../../app/(tabs)/post';
import RootLayout from '../../app/_layout';
import ForgotPassword from '../../app/forgot-password';
import Login from '../../app/login';
import Mfa from '../../app/mfa';
import Phone from '../../app/phone';
import Register from '../../app/register';
import VerifyEmail from '../../app/verify-email';
import Welcome from '../../app/welcome';
import CategoryScreen from '../../app/category/[id]';
import FavoritesScreen from '../../app/favorites';
import ListingScreen from '../../app/listing/[id]';
import SearchScreen from '../../app/search';
import { card, result } from '../cards';
import { fakeFetch, tokenPair } from '../fakes';
import { ME } from '../render';

const ROUTES = {
  _layout: RootLayout,
  '(tabs)/_layout': TabsLayout,
  '(tabs)/index': DiscoverTab,
  '(tabs)/post': PostTab,
  '(tabs)/messages': MessagesTab,
  '(tabs)/orders': OrdersTab,
  '(tabs)/account': AccountTab,
  welcome: Welcome,
  login: Login,
  mfa: Mfa,
  register: Register,
  'verify-email': VerifyEmail,
  'forgot-password': ForgotPassword,
  phone: Phone,
  search: SearchScreen,
  'category/[id]': CategoryScreen,
  'listing/[id]': ListingScreen,
  favorites: FavoritesScreen,
};

// Ağa çıkılmasın: her test kendi sahte API'sini kurar, kurmayan boş yanıt alır.
const realFetch = global.fetch;
beforeEach(() => {
  global.fetch = fakeFetch({}).fetch;
});
afterEach(() => {
  global.fetch = realFetch;
});

describe('Kök gezinme', () => {
  it('market seçilmemişse karşılama ekranını, seçilince sekmeleri gösterir', async () => {
    const user = userEvent.setup();
    await renderRouter(ROUTES, { initialUrl: '/' });

    await user.press(await screen.findByTestId('market-BG'));
    await user.press(screen.getByTestId('welcome-continue'));

    expect(await screen.findByTestId('tab-screen-discover')).toBeOnTheScreen();
    expect(await SecureStore.getItemAsync('argus.market')).toBe('BG');
  });

  it('girişten sonra giriş ekranı kapanır ve hesap sekmesine dönülür', async () => {
    await SecureStore.setItemAsync('argus.market', 'TR');
    await SecureStore.setItemAsync('argus.locale', 'tr');
    const { fetch } = fakeFetch({
      'POST /v1/auth/login': () => ({
        status: 200,
        body: { ...tokenPair(1), user: { id: 'u1', market: 'TR', locale: 'tr' } },
      }),
      'GET /v1/me': () => ({ status: 200, body: ME }),
    });
    global.fetch = fetch;
    const user = userEvent.setup();
    await renderRouter(ROUTES, { initialUrl: '/account' });

    await user.press(await screen.findByTestId('account-login'));
    await user.type(await screen.findByLabelText('E-posta'), 'ayse@example.com');
    await user.type(screen.getByLabelText('Şifre'), 'parola-12345');
    await user.press(screen.getByTestId('login-submit'));

    expect(await screen.findByTestId('account-email')).toHaveTextContent('ayse@example.com');
    await waitFor(() => expect(screen.queryByTestId('login-screen')).not.toBeOnTheScreen());
  });

  it('oturum kapalıyken korumalı ekrana gidilemez', async () => {
    await SecureStore.setItemAsync('argus.market', 'TR');
    await renderRouter(ROUTES, { initialUrl: '/phone' });

    expect(await screen.findByTestId('tab-screen-discover')).toBeOnTheScreen();
    expect(screen.queryByTestId('phone-screen')).not.toBeOnTheScreen();
  });

  it('yeni ilanlardan ilan ayrıntısına gider', async () => {
    await SecureStore.setItemAsync('argus.market', 'TR');
    const listing = card(1);
    global.fetch = fakeFetch({
      'GET /v1/search': () => ({ status: 200, body: result([listing]) }),
      [`GET /v1/listings/${listing.id}`]: () => ({
        status: 200,
        body: {
          ...listing,
          description: 'Açıklama',
          originalLocale: 'tr',
          category: { id: 'c', listingType: 'PHYSICAL', path: [{ id: 'c', name: 'Bisiklet' }] },
          attributes: [],
          previousPrice: null,
          negotiable: false,
          swap: false,
          deposit: null,
          location: null,
          seller: {
            id: 's',
            displayName: 'Satıcı',
            avatarUrl: null,
            type: 'INDIVIDUAL',
            memberSince: '2025-01-01T00:00:00.000Z',
            badges: [],
          },
          photos: [],
        },
      }),
    }).fetch;
    const user = userEvent.setup();
    await renderRouter(ROUTES, { initialUrl: '/' });

    await user.press(await screen.findByTestId(`listing-card-${listing.id}`));
    expect(await screen.findByTestId('listing-screen')).toBeOnTheScreen();
    expect(screen.getByTestId('listing-description')).toHaveTextContent('Açıklama');
  });

  it('oturum kapalıyken favoriler ekranına gidilemez', async () => {
    await SecureStore.setItemAsync('argus.market', 'TR');
    await renderRouter(ROUTES, { initialUrl: '/favorites' });
    expect(await screen.findByTestId('tab-screen-discover')).toBeOnTheScreen();
  });
});
