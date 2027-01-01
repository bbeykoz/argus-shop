import { screen, userEvent, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import CheckoutScreen from '../../app/checkout';
import ListingScreen from '../../app/listing/[id]';
import type { PlaceView, PublicListing } from '../../lib/api/listing-types';
import type { QuoteResult } from '../../lib/checkout';
import { clearPlaceCache } from '../../lib/places';
import { fakeFetch, memoryTokens, SESSION, type FakeCall, type FakeRoute } from '../fakes';
import { ME, renderApp, testPreferences } from '../render';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, [effect]),
  Stack: { Screen: () => null },
}));

const VERIFIED = { ...ME, phoneVerified: true, kycLevel: 1 };
const ORDER = 'tr_00000000-0000-4000-8000-0000000000a1';
const OFFER = 'tr_00000000-0000-4000-8000-0000000000f1';
const TRY = (amountMinor: number) => ({ amountMinor, currency: 'TRY' as const });

const LISTING: PublicListing = {
  id: '00000000-0000-4000-8000-000000000009',
  slug: 'bisiklet-9',
  status: 'ACTIVE',
  title: 'Temiz bisiklet',
  description: 'Az kullanıldı.',
  originalLocale: 'tr',
  category: {
    id: 'c',
    listingType: 'PHYSICAL',
    path: [{ id: 'c', key: 'bikes', name: 'Bisiklet' }],
  },
  attributes: [],
  price: TRY(900_00),
  previousPrice: null,
  negotiable: false,
  swap: false,
  delivery: ['SHIPPING', 'PICKUP'],
  safePayment: true,
  deposit: null,
  location: null,
  seller: {
    id: 'tr_u2',
    displayName: 'Mehmet',
    avatarUrl: null,
    type: 'INDIVIDUAL',
    memberSince: '2025-01-10T10:00:00.000Z',
    badges: [],
  },
  photos: [],
  publishedAt: '2026-12-01T10:00:00.000Z',
};

const PROVINCE: PlaceView = {
  id: 'p34',
  code: '34',
  level: 1,
  name: 'İstanbul',
  lat: null,
  lng: null,
};
const DISTRICT: PlaceView = {
  id: 'p3401',
  code: '3401',
  level: 2,
  name: 'Kadıköy',
  lat: null,
  lng: null,
};

function quote(fulfillment: string, overrides: Partial<QuoteResult> = {}): QuoteResult {
  const shipping = fulfillment === 'PICKUP' ? 0 : 50_00;
  return {
    amounts: {
      item: TRY(900_00),
      multiBuy: TRY(0),
      shipping: TRY(shipping),
      shippingPayer: 'BUYER',
      buyerServiceFee: TRY(0),
      buyerTotal: TRY(900_00 + shipping),
      sellerCommission: TRY(45_00),
      sellerShipping: TRY(0),
      sellerNet: TRY(855_00),
    },
    sellerReady: true,
    pointDelivery: { enabled: false, carriers: [] },
    postalCode: { pattern: '^\\d{5}$', required: false },
    digital: null,
    ...overrides,
  };
}

function routes(
  overrides: Record<string, FakeRoute> = {},
  me: unknown = VERIFIED,
  listing: PublicListing = LISTING,
) {
  return fakeFetch({
    'GET /v1/me': () => ({ status: 200, body: me }),
    [`GET /v1/listings/${listing.id}`]: () => ({ status: 200, body: listing }),
    [`GET /v1/listings/${listing.id}/similar`]: () => ({ status: 200, body: [] }),
    'POST /v1/orders/quote': (call) => ({
      status: 200,
      body: quote((call.body as { fulfillment: string }).fulfillment),
    }),
    'GET /v1/places': (call) => ({
      status: 200,
      body: call.url.includes('parent=') ? [DISTRICT] : [PROVINCE],
    }),
    ...overrides,
  });
}

const created = (checkout: boolean) => ({
  status: 201,
  body: {
    order: { id: ORDER },
    checkout: checkout ? { paymentId: 'pay1', redirectUrl: 'https://pay.example/3ds/pay1' } : null,
  },
});

const orderCalls = (calls: readonly FakeCall[]) =>
  calls.filter((c) => c.method === 'POST' && c.url === '/v1/orders');

beforeEach(() => {
  jest.clearAllMocks();
  clearPlaceCache();
  jest.mocked(useLocalSearchParams).mockReturnValue({ listing: LISTING.id });
});

describe('İlanda Güvenli Öde', () => {
  beforeEach(() => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: LISTING.id });
  });

  it('oturum yoksa girişe, varsa ödeme ekranına', async () => {
    const user = userEvent.setup();
    const first = await renderApp(<ListingScreen />, {
      tokens: memoryTokens(),
      fetch: routes({}, null).fetch,
    });
    await user.press(await screen.findByTestId('listing-buy'));
    expect(router.push).toHaveBeenLastCalledWith('/login');
    await first.unmount();

    await renderApp(<ListingScreen />, { tokens: memoryTokens(SESSION), fetch: routes().fetch });
    const buy = await screen.findByTestId('listing-buy');
    expect(buy).toHaveTextContent('Güvenli Öde ile satın al');
    await user.press(buy);
    expect(router.push).toHaveBeenLastCalledWith({
      pathname: '/checkout',
      params: { listing: LISTING.id },
    });
  });

  it('kendi ilanında, askıdaki hesapta ve teslim seçeneği yokken gösterilmez', async () => {
    const own = await renderApp(<ListingScreen />, {
      tokens: memoryTokens(SESSION),
      fetch: routes({}, { ...VERIFIED, id: 'tr_u2' }).fetch,
    });
    expect(await screen.findByTestId('listing-screen')).toBeOnTheScreen();
    await waitFor(() => expect(screen.queryByTestId('listing-share')).toBeOnTheScreen());
    expect(screen.queryByTestId('listing-buy')).toBeNull();
    await own.unmount();

    const suspended = await renderApp(<ListingScreen />, {
      tokens: memoryTokens(SESSION),
      fetch: routes({}, { ...VERIFIED, status: 'SUSPENDED' }).fetch,
    });
    expect(await screen.findByTestId('listing-contact')).toBeOnTheScreen();
    expect(screen.queryByTestId('listing-buy')).toBeNull();
    await suspended.unmount();

    await renderApp(<ListingScreen />, {
      tokens: memoryTokens(SESSION),
      fetch: routes({}, VERIFIED, { ...LISTING, delivery: [] }).fetch,
    });
    expect(await screen.findByTestId('listing-contact')).toBeOnTheScreen();
    expect(screen.queryByTestId('listing-buy')).toBeNull();
  });

  it('kapora kategorisinde "Kapora öde"', async () => {
    const car: PublicListing = {
      ...LISTING,
      category: {
        id: 'v',
        listingType: 'VEHICLE',
        path: [{ id: 'v', key: 'vehicles', name: 'Vasıta' }],
      },
      deposit: TRY(10_000_00),
    };
    await renderApp(<ListingScreen />, {
      tokens: memoryTokens(SESSION),
      fetch: routes({}, VERIFIED, car).fetch,
    });
    expect(await screen.findByTestId('listing-buy')).toHaveTextContent('Kapora öde');
  });
});

describe('Ödeme ekranı', () => {
  it('kargo: adres, tutar, sipariş, ödeme sayfası ve sipariş ekranı', async () => {
    let fail = true;
    const { fetch, calls } = routes({
      'POST /v1/orders': () =>
        fail
          ? {
              status: 400,
              body: {
                code: 'common.errors.validation',
                message: 'Geçersiz istek.',
                fields: [{ field: 'address.line', code: 'too_small' }],
              },
            }
          : created(true),
    });
    const user = userEvent.setup();
    await renderApp(<CheckoutScreen />, { tokens: memoryTokens(SESSION), fetch });
    expect(await screen.findByTestId('checkout-total')).toHaveTextContent('₺950,00');
    expect(screen.getByTestId('checkout-submit')).toHaveTextContent('₺950,00 öde');
    expect(screen.queryByTestId('address-kind-POINT')).toBeNull();

    await user.type(screen.getByTestId('address-fullName'), 'Ayşe Yılmaz');
    await user.type(screen.getByTestId('address-phone'), '05321234567');
    await user.press(screen.getByTestId('address-place'));
    await user.press(await screen.findByTestId('place-34'));
    await user.press(await screen.findByTestId('place-3401'));
    expect(screen.getByTestId('address-place')).toHaveTextContent('Kadıköy, İstanbul');
    await user.type(screen.getByTestId('address-line'), 'Moda');
    await user.press(screen.getByTestId('checkout-submit'));
    expect(await screen.findByText('Bu alan çok kısa.')).toBeOnTheScreen();
    expect(router.replace).not.toHaveBeenCalled();

    fail = false;
    await user.type(screen.getByTestId('address-line'), ' Cd. No 1');
    await user.press(screen.getByTestId('checkout-submit'));
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith({
        pathname: '/order/[id]',
        params: { id: ORDER },
      }),
    );
    expect(openBrowserAsync).toHaveBeenCalledWith('https://pay.example/3ds/pay1');
    const [firstTry, secondTry] = orderCalls(calls);
    expect(secondTry?.body).toEqual({
      listingId: LISTING.id,
      fulfillment: 'SHIPPING',
      address: {
        kind: 'ADDRESS',
        fullName: 'Ayşe Yılmaz',
        phone: '05321234567',
        placeId: 'p3401',
        line: 'Moda Cd. No 1',
      },
    });
    // Aynı ekranda tekrar deneme aynı anahtarla: ikinci sipariş açılmaz.
    expect(firstTry?.headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
    expect(secondTry?.headers['Idempotency-Key']).toBe(firstTry?.headers['Idempotency-Key']);
  });

  it('elden teslim: tutar yeniden alınır, adres gönderilmez; teklif tutarıyla', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ listing: LISTING.id, offer: OFFER });
    const { fetch, calls } = routes({ 'POST /v1/orders': () => created(true) });
    const user = userEvent.setup();
    await renderApp(<CheckoutScreen />, { tokens: memoryTokens(SESSION), fetch });
    expect(await screen.findByTestId('checkout-offer-note')).toBeOnTheScreen();
    await user.press(await screen.findByTestId('fulfillment-PICKUP'));
    await waitFor(() => expect(screen.getByTestId('checkout-total')).toHaveTextContent('₺900,00'));
    expect(screen.queryByTestId('checkout-address')).toBeNull();
    const quotes = calls.filter((c) => c.url === '/v1/orders/quote').map((c) => c.body);
    expect(quotes).toEqual([
      { listingId: LISTING.id, fulfillment: 'SHIPPING', offerId: OFFER },
      { listingId: LISTING.id, fulfillment: 'PICKUP', offerId: OFFER },
    ]);
    await user.press(screen.getByTestId('checkout-submit'));
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    expect(orderCalls(calls)[0]?.body).toEqual({
      listingId: LISTING.id,
      fulfillment: 'PICKUP',
      offerId: OFFER,
    });
  });

  it('BG kapıda ödeme: kargo ofisi, ödeme sayfası açılmaz', async () => {
    const bgListing: PublicListing = {
      ...LISTING,
      price: { amountMinor: 50_00, currency: 'EUR' },
      seller: { ...LISTING.seller, id: 'bg_u2' },
    };
    const { fetch, calls } = routes(
      {
        'POST /v1/orders/quote': () => ({
          status: 200,
          body: quote('CASH_ON_DELIVERY', {
            pointDelivery: { enabled: true, carriers: ['econt', 'speedy', 'boxnow'] },
          }),
        }),
        'POST /v1/orders': () => created(false),
      },
      { ...VERIFIED, market: 'BG' },
      bgListing,
    );
    const user = userEvent.setup();
    await renderApp(<CheckoutScreen />, {
      tokens: memoryTokens(SESSION),
      fetch,
      prefs: testPreferences({ market: 'BG', suggestedMarket: 'BG' }),
    });
    await user.press(await screen.findByTestId('fulfillment-CASH_ON_DELIVERY'));
    await user.press(await screen.findByTestId('address-kind-POINT'));
    expect(screen.queryByTestId('address-carrier-boxnow')).toBeNull();
    await user.press(screen.getByTestId('address-carrier-speedy'));
    await user.type(screen.getByTestId('address-fullName'), 'Ivan Petrov');
    await user.type(screen.getByTestId('address-phone'), '+359888123456');
    await user.type(screen.getByTestId('address-pointCode'), 'SOF-12');
    expect(screen.getByTestId('checkout-submit')).toHaveTextContent('Kapıda ödemeli siparişi ver');
    await user.press(screen.getByTestId('checkout-submit'));
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    expect(openBrowserAsync).not.toHaveBeenCalled();
    expect(orderCalls(calls)[0]?.body).toEqual({
      listingId: LISTING.id,
      fulfillment: 'CASH_ON_DELIVERY',
      address: {
        kind: 'POINT',
        fullName: 'Ivan Petrov',
        phone: '+359888123456',
        carrier: 'speedy',
        pointCode: 'SOF-12',
      },
    });
  });

  it('telefon doğrulanmamış: tutar alınamaz, doğrulamaya gider', async () => {
    const { fetch } = routes(
      {
        'POST /v1/orders/quote': () => ({
          status: 403,
          body: { code: 'kyc.errors.levelRequired', message: 'Önce telefonunu doğrula.' },
        }),
      },
      ME,
    );
    const user = userEvent.setup();
    await renderApp(<CheckoutScreen />, { tokens: memoryTokens(SESSION), fetch });
    expect(await screen.findByTestId('checkout-quote-error')).toHaveTextContent(
      'Önce telefonunu doğrula.',
    );
    expect(screen.getByTestId('checkout-submit')).toBeDisabled();
    await user.press(screen.getByTestId('checkout-verify'));
    expect(router.push).toHaveBeenCalledWith('/phone');
  });

  it('satıcı hazır değilse uyarı ve kapalı düğme', async () => {
    const { fetch } = routes({
      'POST /v1/orders/quote': () => ({
        status: 200,
        body: quote('SHIPPING', { sellerReady: false }),
      }),
    });
    await renderApp(<CheckoutScreen />, { tokens: memoryTokens(SESSION), fetch });
    expect(await screen.findByTestId('checkout-seller-not-ready')).toBeOnTheScreen();
    expect(screen.getByTestId('checkout-submit')).toBeDisabled();
  });

  it('dijital ilan sitede; kapalı ilan ve geçersiz parametre', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ listing: LISTING.id, offer: OFFER });
    const user = userEvent.setup();
    const digital = await renderApp(<CheckoutScreen />, {
      tokens: memoryTokens(SESSION),
      fetch: routes({}, VERIFIED, { ...LISTING, delivery: ['DIGITAL'] }).fetch,
    });
    await user.press(await screen.findByTestId('checkout-site'));
    expect(openBrowserAsync).toHaveBeenCalledWith(
      `http://tr.localhost:3000/tr/satin-al/${LISTING.id}?offer=${OFFER}`,
    );
    await digital.unmount();

    const own = await renderApp(<CheckoutScreen />, {
      tokens: memoryTokens(SESSION),
      fetch: routes({}, { ...VERIFIED, id: 'tr_u2' }).fetch,
    });
    expect(await screen.findByTestId('checkout-unavailable')).toBeOnTheScreen();
    await own.unmount();

    jest.mocked(useLocalSearchParams).mockReturnValue({ listing: 'nope' });
    await renderApp(<CheckoutScreen />, {
      tokens: memoryTokens(SESSION),
      fetch: routes().fetch,
    });
    expect(screen.getByTestId('checkout-error')).toBeOnTheScreen();
  });
});
