import { act, screen, userEvent, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { openBrowserAsync } from 'expo-web-browser';
import { useState } from 'react';
import { Alert, AppState, Pressable, type AppStateStatus } from 'react-native';
import CartScreen from '../../app/cart';
import CartCheckoutScreen from '../../app/cart-checkout';
import CartOrderScreen from '../../app/cart-order/[id]';
import ListingScreen from '../../app/listing/[id]';
import OrderScreen from '../../app/order/[id]';
import { CartButton } from '../../components/cart/cart-button';
import type { PlaceView } from '../../lib/api/listing-types';
import { clearPlaceCache } from '../../lib/places';
import { cartLine, cartView, GROUP, groupView, listingUuid, TRY } from '../cart';
import { fakeFetch, memoryTokens, SESSION, type FakeRoute } from '../fakes';
import { LISTING } from '../recent';
import { ME, renderApp, testPreferences } from '../render';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, [effect]),
  Stack: { Screen: () => null },
}));

const VERIFIED = { ...ME, phoneVerified: true, kycLevel: 1 };
const KEY = 'argus.cart.TR';
const PRODUCT = {
  ...LISTING,
  id: listingUuid(1),
  status: 'ACTIVE' as const,
  safePayment: true,
  delivery: ['SHIPPING'],
  cartable: true,
  stock: { left: 5, max: 5 },
  seller: { ...LISTING.seller, id: 'tr_u2' },
};
const PLACE = (id: string, level: number, name: string): PlaceView => ({
  id,
  code: id,
  level,
  name,
  lat: null,
  lng: null,
});

function routes(overrides: Record<string, FakeRoute> = {}, me: unknown = VERIFIED) {
  return fakeFetch({
    'GET /v1/me': () => ({ status: 200, body: me }),
    'GET /v1/cart/count': () => ({ status: 200, body: { count: 0, refs: [] } }),
    [`GET /v1/listings/${PRODUCT.id}`]: () => ({ status: 200, body: PRODUCT }),
    [`GET /v1/listings/${PRODUCT.id}/similar`]: () => ({ status: 200, body: [] }),
    'GET /v1/places': (call) => ({
      status: 200,
      body: call.url.includes('parent=')
        ? [PLACE('p3401', 2, 'Kadıköy')]
        : [PLACE('p34', 1, 'İstanbul')],
    }),
    ...overrides,
  });
}

const guest = (fetch: typeof globalThis.fetch) => ({
  tokens: memoryTokens(),
  fetch,
  cart: true,
});
const member = (fetch: typeof globalThis.fetch) => ({
  tokens: memoryTokens(SESSION),
  fetch,
  cart: true,
});

beforeEach(() => {
  jest.clearAllMocks();
  clearPlaceCache();
  jest.mocked(useLocalSearchParams).mockReturnValue({ id: PRODUCT.id });
});

describe('Sepete Ekle', () => {
  it('ziyaretçide cihaza yazar, sayaç artar, düğme sepete götürür', async () => {
    const { fetch, calls } = routes({
      'POST /v1/cart/preview': () => ({ status: 200, body: cartView([cartLine(1)]) }),
    });
    const user = userEvent.setup();
    await renderApp(
      <>
        <CartButton />
        <ListingScreen />
      </>,
      guest(fetch),
    );
    await user.press(await screen.findByTestId('add-to-cart'));
    expect(await screen.findByTestId('add-to-cart-go')).toBeOnTheScreen();
    expect(screen.getByTestId('header-cart-badge')).toHaveTextContent('1');
    expect(await SecureStore.getItemAsync(KEY)).toBe(`${PRODUCT.id}.1`);
    expect(calls.some((c) => c.url.startsWith('/v1/cart/items'))).toBe(false);
    await user.press(screen.getByTestId('add-to-cart-go'));
    expect(router.push).toHaveBeenCalledWith('/cart');
  });

  it('üyede hesabın sepetine ekler; hata nedenini gösterir', async () => {
    let fail = true;
    const { fetch } = routes({
      [`POST /v1/cart/items/${PRODUCT.id}`]: () =>
        fail
          ? { status: 409, body: { code: 'payment.errors.cartFull', message: 'Sepet dolu' } }
          : { status: 200, body: { count: 3, quantity: 1 } },
    });
    const user = userEvent.setup();
    await renderApp(<ListingScreen />, member(fetch));
    await user.press(await screen.findByTestId('add-to-cart'));
    expect(await screen.findByTestId('add-to-cart-error')).toHaveTextContent('Sepet dolu');
    fail = false;
    await user.press(screen.getByTestId('add-to-cart'));
    expect(await screen.findByTestId('add-to-cart-go')).toBeOnTheScreen();
    expect(await SecureStore.getItemAsync(KEY)).toBeNull();
  });

  it('cihaz deposu yazamazsa söyler, düğme yeniden denenebilir', async () => {
    const { fetch } = routes({
      'POST /v1/cart/preview': () => ({ status: 200, body: cartView([cartLine(1)]) }),
    });
    const user = userEvent.setup();
    await renderApp(<ListingScreen />, guest(fetch));
    jest.mocked(SecureStore.setItemAsync).mockRejectedValueOnce(new Error('dolu'));
    await user.press(await screen.findByTestId('add-to-cart'));
    expect(await screen.findByTestId('add-to-cart-error')).toHaveTextContent(/kaydedilemedi/);
    expect(screen.queryByTestId('add-to-cart-go')).not.toBeOnTheScreen();
    await user.press(screen.getByTestId('add-to-cart'));
    expect(await screen.findByTestId('add-to-cart-go')).toBeOnTheScreen();
  });

  it('üyenin sepeti bilinmiyorken gösterilmez', async () => {
    const { fetch, calls } = routes({
      'GET /v1/cart/count': () => ({ status: 503, body: { code: 'x', message: 'yok' } }),
    });
    await renderApp(<ListingScreen />, member(fetch));
    await screen.findByTestId('listing-screen');
    await waitFor(() => expect(calls.some((c) => c.url === '/v1/cart/count')).toBe(true));
    await act(async () => undefined);
    expect(screen.queryByTestId('add-to-cart')).not.toBeOnTheScreen();
  });

  it('mağaza ürünü değilse ve kendi ilanındaysa gösterilmez', async () => {
    const plain = routes({
      [`GET /v1/listings/${PRODUCT.id}`]: () => ({
        status: 200,
        body: { ...PRODUCT, cartable: false },
      }),
    });
    const first = await renderApp(<ListingScreen />, guest(plain.fetch));
    expect(await screen.findByTestId('listing-buy')).toBeOnTheScreen();
    expect(screen.queryByTestId('add-to-cart')).not.toBeOnTheScreen();
    await first.unmount();

    const own = routes({}, { ...VERIFIED, id: 'tr_u2' });
    await renderApp(<ListingScreen />, member(own.fetch));
    await screen.findByTestId('listing-screen');
    await waitFor(() => expect(own.calls.some((c) => c.url === '/v1/me')).toBe(true));
    expect(screen.queryByTestId('add-to-cart')).not.toBeOnTheScreen();
  });
});

describe('Sepet ekranı', () => {
  it('mağazaya göre gruplar; adet, çıkarma, geri alma ve alınamama nedeni', async () => {
    let lines = [cartLine(1), cartLine(2, { addedPrice: TRY(120_00) })];
    const { fetch, calls } = routes({
      'GET /v1/cart': () => ({
        status: 200,
        body: cartView(lines, {
          unavailable: [
            cartLine(3, { reason: 'payment.errors.safePaymentOff', price: null, amounts: null }),
          ],
        }),
      }),
      [`PUT /v1/cart/items/${listingUuid(1)}`]: () => {
        lines = [cartLine(1, { quantity: 2 }), lines[1]!];
        return { status: 204 };
      },
      [`DELETE /v1/cart/items/${listingUuid(1)}`]: () => {
        lines = lines.slice(1);
        return { status: 204 };
      },
      [`POST /v1/cart/items/${listingUuid(1)}`]: () => {
        lines = [cartLine(1, { quantity: 2 }), ...lines];
        return { status: 200, body: { count: 3, quantity: 2 } };
      },
    });
    const user = userEvent.setup();
    await renderApp(<CartScreen />, member(fetch));
    expect(await screen.findByText('Mağaza 1')).toBeOnTheScreen();
    expect(screen.getByText('Mağaza 2')).toBeOnTheScreen();
    expect(screen.getByText('Eklediğinizden beri ₺20,00 ucuzladı')).toBeOnTheScreen();
    expect(screen.getByText('Satıcı bu ilanda güvenli ödeme sunmuyor.')).toBeOnTheScreen();
    expect(screen.getByTestId('cart-total')).toHaveTextContent('₺200,00');

    await user.press(screen.getByTestId(`cart-more-${listingUuid(1)}`));
    await waitFor(() =>
      expect(screen.getByTestId(`cart-quantity-${listingUuid(1)}`)).toHaveTextContent('2'),
    );
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({ quantity: 2 });

    await user.press(screen.getByTestId(`cart-remove-${listingUuid(1)}`));
    await waitFor(() => expect(screen.queryByText('Ürün 1')).not.toBeOnTheScreen());
    await user.press(screen.getByTestId('cart-undo'));
    expect(await screen.findByText('Ürün 1')).toBeOnTheScreen();
    expect(
      calls.find((c) => c.url === `/v1/cart/items/${listingUuid(1)}` && c.method === 'POST')?.body,
    ).toEqual({ quantity: 2 });
    expect(screen.queryByTestId('cart-undo')).not.toBeOnTheScreen();

    await user.press(screen.getByTestId('cart-approve'));
    expect(router.push).toHaveBeenCalledWith('/cart-checkout');
  });

  it('aynı ürünün iki bedeni iki satırdır; adet ve çıkarma yalnızca kendi satırına gider', async () => {
    const ref = (n: number) => `${listingUuid(1)}_${listingUuid(n)}`;
    const line = (n: number, variant: string) => cartLine(1, { ref: ref(n), variant });
    let lines = [line(11, 'M'), line(12, 'L')];
    const { fetch, calls } = routes({
      'GET /v1/cart': () => ({ status: 200, body: cartView(lines) }),
      [`DELETE /v1/cart/items/${ref(11)}`]: () => {
        lines = lines.slice(1);
        return { status: 204 };
      },
    });
    const user = userEvent.setup();
    await renderApp(<CartScreen />, member(fetch));
    expect(await screen.findByText('M')).toBeOnTheScreen();
    expect(screen.getByText('L')).toBeOnTheScreen();
    await user.press(screen.getByTestId(`cart-remove-${ref(11)}`));
    await waitFor(() => expect(screen.queryByText('M')).not.toBeOnTheScreen());
    expect(screen.getByText('L')).toBeOnTheScreen();
    expect(calls.filter((c) => c.method === 'DELETE')).toHaveLength(1);
  });

  it('ziyaretçi sepeti cihazdan gelir, ödeme girişe götürür; boş sepet yönlendirir', async () => {
    await SecureStore.setItemAsync(KEY, `${listingUuid(1)}.2`);
    const { fetch, calls } = routes({
      'POST /v1/cart/preview': (call) => ({
        status: 200,
        body: (call.body as { items: unknown[] }).items.length
          ? cartView([cartLine(1, { quantity: 2 })], { dropped: [listingUuid(9)] })
          : cartView([]),
      }),
    });
    const user = userEvent.setup();
    await renderApp(<CartScreen />, guest(fetch));
    expect(await screen.findByText('Ürün 1')).toBeOnTheScreen();
    expect(calls.find((c) => c.url === '/v1/cart/preview')?.body).toEqual({
      items: [{ listingId: listingUuid(1), quantity: 2 }],
    });
    expect(screen.getByTestId('cart-dropped')).toBeOnTheScreen();
    await user.press(screen.getByTestId('cart-approve'));
    expect(router.push).toHaveBeenCalledWith('/login');
    await user.press(screen.getByTestId(`cart-remove-${listingUuid(1)}`));
    expect(await screen.findByTestId('cart-empty')).toBeOnTheScreen();
    expect(await SecureStore.getItemAsync(KEY)).toBeNull();
  });

  it('girişte cihazdaki sepet hesaba geçer ve bir kez karşılar', async () => {
    await SecureStore.setItemAsync(KEY, `${listingUuid(1)}.2~${listingUuid(2)}.1`);
    let merged = false;
    const { fetch, calls } = routes({
      'POST /v1/cart/merge': () => {
        merged = true;
        return { status: 200, body: { count: 1, merged: [listingUuid(1)], skipped: 1, full: [] } };
      },
      'GET /v1/cart': () => ({ status: 200, body: cartView(merged ? [cartLine(1)] : []) }),
    });
    const user = userEvent.setup();
    await renderApp(<CartScreen />, member(fetch));
    expect(await screen.findByTestId('cart-welcome')).toHaveTextContent(
      /1 ürün hesabınıza eklendi\. 1 ürün artık alınamıyor\./,
    );
    expect(await screen.findByText('Ürün 1')).toBeOnTheScreen();
    expect(calls.filter((c) => c.url === '/v1/cart/merge')).toHaveLength(1);
    expect(await SecureStore.getItemAsync(KEY)).toBeNull();
    await user.press(screen.getByTestId('cart-welcome-close'));
    expect(screen.queryByTestId('cart-welcome')).not.toBeOnTheScreen();
  });

  it('birleştirme başarısızsa cihazdaki sepet durur; başka pazarda sepet kapalı', async () => {
    await SecureStore.setItemAsync(KEY, `${listingUuid(1)}.2`);
    const down = routes({
      'POST /v1/cart/merge': () => ({ status: 503, body: { code: 'x', message: 'yok' } }),
      'GET /v1/cart': () => ({ status: 200, body: cartView([]) }),
    });
    const first = await renderApp(<CartScreen />, member(down.fetch));
    expect(await screen.findByTestId('cart-empty')).toBeOnTheScreen();
    expect(await SecureStore.getItemAsync(KEY)).toBe(`${listingUuid(1)}.2`);
    await first.unmount();

    const other = routes({}, { ...VERIFIED, market: 'BG' });
    await renderApp(<CartScreen />, { ...member(other.fetch), prefs: testPreferences() });
    expect(await screen.findByTestId('cart-other-market')).toBeOnTheScreen();
    expect(other.calls.some((c) => c.url.startsWith('/v1/cart'))).toBe(false);
  });
});

/** Sepet ekranını kapatıp yeniden açar. */
function Reopenable() {
  const [opened, setOpened] = useState(0);
  return (
    <>
      <Pressable testID="reopen" onPress={() => setOpened(opened + 1)} />
      <CartScreen key={opened} />
    </>
  );
}

describe('Sepet ekranı: kesintiler', () => {
  const down = { status: 503, body: { code: 'x', message: 'Hizmet yok' } };

  it('hesap bilgisi veya sayaç alınamazsa sonsuz beklemez; yeniden dene çalışır', async () => {
    let me = true;
    let count = true;
    const { fetch } = routes({
      'GET /v1/me': () => (me ? down : { status: 200, body: VERIFIED }),
      'GET /v1/cart/count': () =>
        count ? down : { status: 200, body: { count: 1, refs: [listingUuid(1)] } },
      'GET /v1/cart': () => ({ status: 200, body: cartView([cartLine(1)]) }),
    });
    const user = userEvent.setup();
    await renderApp(<CartScreen />, member(fetch));
    expect(await screen.findByTestId('cart-error')).toBeOnTheScreen();
    me = false;
    await user.press(screen.getByTestId('cart-retry'));
    expect(await screen.findByTestId('cart-error')).toBeOnTheScreen();
    count = false;
    await user.press(screen.getByTestId('cart-retry'));
    expect(await screen.findByText('Ürün 1')).toBeOnTheScreen();
    expect(screen.queryByTestId('cart-error')).not.toBeOnTheScreen();
  });

  it('başarısız birleştirme sepet yeniden açılınca denenir', async () => {
    await SecureStore.setItemAsync(KEY, `${listingUuid(1)}.2`);
    let broken = true;
    const { fetch } = routes({
      'POST /v1/cart/merge': () => {
        if (broken) return down;
        return {
          status: 200,
          body: { count: 1, merged: [listingUuid(1)], skipped: 0, full: [] },
        };
      },
      'GET /v1/cart': () => ({ status: 200, body: cartView(broken ? [] : [cartLine(1)]) }),
    });
    const user = userEvent.setup();
    await renderApp(<Reopenable />, member(fetch));
    expect(await screen.findByTestId('cart-empty')).toBeOnTheScreen();
    broken = false;
    await user.press(screen.getByTestId('reopen'));
    expect(await screen.findByText('Ürün 1')).toBeOnTheScreen();
    expect(await SecureStore.getItemAsync(KEY)).toBeNull();
  });

  it('hesabın sepeti doluysa giremeyen ürün cihazda kalır ve söylenir', async () => {
    await SecureStore.setItemAsync(KEY, `${listingUuid(1)}.1~${listingUuid(2)}.3`);
    const { fetch } = routes({
      'POST /v1/cart/merge': () => ({
        status: 200,
        body: { count: 20, merged: [listingUuid(1)], skipped: 0, full: [listingUuid(2)] },
      }),
      'GET /v1/cart': () => ({ status: 200, body: cartView([cartLine(1)]) }),
    });
    await renderApp(<CartScreen />, member(fetch));
    expect(await screen.findByTestId('cart-welcome')).toHaveTextContent(/sepetiniz dolu/);
    expect(await SecureStore.getItemAsync(KEY)).toBe(`${listingUuid(2)}.3`);
  });

  it('satıştan kalkan ürün cihazdan silinir, bilgi ekranda kalır', async () => {
    await SecureStore.setItemAsync(KEY, `${listingUuid(1)}.1~${listingUuid(9)}.1`);
    const { fetch } = routes({
      'POST /v1/cart/preview': (call) => ({
        status: 200,
        body: cartView([cartLine(1)], {
          dropped: (call.body as { items: { listingId: string }[] }).items
            .map((item) => item.listingId)
            .filter((id) => id === listingUuid(9)),
        }),
      }),
    });
    await renderApp(
      <>
        <CartButton />
        <CartScreen />
      </>,
      guest(fetch),
    );
    expect(await screen.findByTestId('cart-dropped')).toBeOnTheScreen();
    await waitFor(() => expect(screen.getByTestId('header-cart-badge')).toHaveTextContent('1'));
    expect(await SecureStore.getItemAsync(KEY)).toBe(`${listingUuid(1)}.1`);
    expect(screen.getByTestId('cart-dropped')).toBeOnTheScreen();
  });

  it('işlemden sonra sepet okunamazsa eski sepetin üstünde söyler ve yeniden dener', async () => {
    let broken = false;
    let lines = [cartLine(1), cartLine(2)];
    const { fetch } = routes({
      'GET /v1/cart': () => (broken ? down : { status: 200, body: cartView(lines) }),
      [`DELETE /v1/cart/items/${listingUuid(1)}`]: () => {
        lines = lines.slice(1);
        broken = true;
        return { status: 204 };
      },
    });
    const user = userEvent.setup();
    await renderApp(<CartScreen />, member(fetch));
    await user.press(await screen.findByTestId(`cart-remove-${listingUuid(1)}`));
    expect(await screen.findByTestId('cart-error')).toHaveTextContent('Hizmet yok');
    broken = false;
    await user.press(screen.getByTestId('cart-retry'));
    await waitFor(() => expect(screen.queryByText('Ürün 1')).not.toBeOnTheScreen());
    expect(screen.queryByTestId('cart-error')).not.toBeOnTheScreen();
  });

  it('stok azaldıysa adet kalan adede düşürülür', async () => {
    const { fetch, calls } = routes({
      'GET /v1/cart': () => ({
        status: 200,
        body: cartView([], {
          count: 1,
          unavailable: [
            cartLine(1, {
              quantity: 5,
              maxQuantity: 2,
              reason: 'digital.errors.outOfStock',
              amounts: null,
            }),
          ],
        }),
      }),
      [`PUT /v1/cart/items/${listingUuid(1)}`]: () => ({ status: 204 }),
    });
    const user = userEvent.setup();
    await renderApp(<CartScreen />, member(fetch));
    await user.press(await screen.findByTestId(`cart-less-${listingUuid(1)}`));
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({ quantity: 2 }),
    );
  });

  it('sayaç ödeme bekleyen ürünleri de sayar', async () => {
    const { fetch } = routes({
      'GET /v1/cart/count': () => ({
        status: 200,
        body: { count: 2, refs: [listingUuid(1), listingUuid(2)] },
      }),
      'GET /v1/cart': () => ({ status: 200, body: cartView([cartLine(1)], { count: 2 }) }),
    });
    await renderApp(
      <>
        <CartButton />
        <CartScreen />
      </>,
      member(fetch),
    );
    expect(await screen.findByText('Ürün 1')).toBeOnTheScreen();
    await act(async () => undefined);
    expect(screen.getByTestId('header-cart-badge')).toHaveTextContent('2');
  });
});

describe('Sepet ödemesi', () => {
  it('tek adresle tek ödeme; 409 sonrası güncel tutar yeniden onaylanır', async () => {
    let lines = [cartLine(1), cartLine(2)];
    let changed = true;
    const { fetch, calls } = routes({
      'GET /v1/cart': () => ({ status: 200, body: cartView(lines) }),
      'POST /v1/cart/checkout': () => {
        if (changed) {
          changed = false;
          lines = [cartLine(1)];
          return {
            status: 409,
            body: { code: 'payment.errors.cartChanged', message: 'Sepetiniz değişti.' },
          };
        }
        return {
          status: 201,
          body: { group: groupView(), checkout: { redirectUrl: 'https://pay.example/3ds/1' } },
        };
      },
    });
    const user = userEvent.setup();
    await renderApp(<CartCheckoutScreen />, member(fetch));
    expect(await screen.findByTestId('cart-pay')).toHaveTextContent('₺200,00 öde');
    await user.type(screen.getByTestId('address-fullName'), 'Mehmet Demir');
    await user.type(screen.getByTestId('address-phone'), '05331234567');
    await user.press(screen.getByTestId('address-place'));
    await user.press(await screen.findByText('İstanbul'));
    await user.press(await screen.findByText('Kadıköy'));
    await user.type(screen.getByTestId('address-line'), 'Bahariye Cad. 5');
    await user.press(screen.getByTestId('cart-pay'));

    expect(await screen.findByTestId('cart-checkout-error')).toHaveTextContent(
      'Sepetiniz değişti.',
    );
    await waitFor(() => expect(screen.getByTestId('cart-pay')).toHaveTextContent('₺100,00 öde'));
    expect(openBrowserAsync).not.toHaveBeenCalled();

    await user.press(screen.getByTestId('cart-pay'));
    await waitFor(() => expect(openBrowserAsync).toHaveBeenCalledWith('https://pay.example/3ds/1'));
    expect(router.replace).toHaveBeenCalledWith({
      pathname: '/cart-order/[id]',
      params: { id: GROUP },
    });
    const sent = calls.filter((c) => c.url === '/v1/cart/checkout');
    expect(sent.map((c) => (c.body as { expectedTotalMinor: number }).expectedTotalMinor)).toEqual([
      200_00, 100_00,
    ]);
    expect(sent[1]!.body).toMatchObject({
      address: { kind: 'ADDRESS', fullName: 'Mehmet Demir', placeId: 'p3401' },
    });
    expect(sent[0]!.headers['Idempotency-Key']).toBeTruthy();
  });

  it('telefonu doğrulanmamış üye form yerine doğrulamaya gider', async () => {
    const { fetch } = routes(
      { 'GET /v1/cart': () => ({ status: 200, body: cartView([cartLine(1)]) }) },
      ME,
    );
    const user = userEvent.setup();
    await renderApp(<CartCheckoutScreen />, member(fetch));
    await user.press(await screen.findByTestId('cart-verify-phone'));
    expect(router.push).toHaveBeenCalledWith('/phone');
    expect(screen.queryByTestId('cart-pay')).not.toBeOnTheScreen();
  });
});

describe('Birlikte ödenen siparişler', () => {
  const confirm = () =>
    act(async () => {
      const buttons = jest.mocked(Alert.alert).mock.calls.at(-1)![2]!;
      buttons.at(-1)!.onPress!();
    });

  beforeEach(() => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: GROUP });
  });

  it('bekleyen sepet yeniden ödenir; vazgeçince sepete dönülür', async () => {
    let paid = false;
    const { fetch, calls } = routes({
      [`GET /v1/checkouts/${GROUP}`]: () => ({
        status: 200,
        body: groupView(paid ? { status: 'PAID' } : { declined: true }),
      }),
      [`POST /v1/checkouts/${GROUP}/pay`]: () => {
        paid = true;
        return { status: 200, body: { redirectUrl: 'https://pay.example/3ds/2' } };
      },
      [`POST /v1/checkouts/${GROUP}/cancel`]: () => ({ status: 200, body: {} }),
    });
    const user = userEvent.setup();
    const first = await renderApp(<CartOrderScreen />, member(fetch));
    expect(await screen.findByTestId('group-declined')).toBeOnTheScreen();
    await user.press(screen.getByTestId('group-pay'));
    expect(await screen.findByText('Ödemeniz alındı')).toBeOnTheScreen();
    expect(openBrowserAsync).toHaveBeenCalledWith('https://pay.example/3ds/2');
    expect(screen.queryByTestId('group-pay')).not.toBeOnTheScreen();
    await user.press(screen.getByText('Ürün 2'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/order/[id]',
      params: { id: 'tr_00000000-0000-4000-8000-0000000000d2' },
    });
    await first.unmount();

    paid = false;
    await renderApp(<CartOrderScreen />, member(fetch));
    await user.press(await screen.findByTestId('group-cancel'));
    await confirm();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/cart'));
    expect(calls.some((c) => c.url === `/v1/checkouts/${GROUP}/cancel`)).toBe(true);
  });

  it('ödeme sayfasından dönülünce durum ve sayaç yenilenir (Android)', async () => {
    let paid = false;
    const { fetch } = routes({
      'GET /v1/cart/count': () => ({
        status: 200,
        body: paid ? { count: 0, refs: [] } : { count: 1, refs: [listingUuid(1)] },
      }),
      [`GET /v1/checkouts/${GROUP}`]: () => ({
        status: 200,
        body: groupView(paid ? { status: 'PAID' } : {}),
      }),
      [`POST /v1/checkouts/${GROUP}/pay`]: () => ({
        status: 200,
        body: { redirectUrl: 'https://pay.example/3ds/2' },
      }),
    });
    const user = userEvent.setup();
    await renderApp(
      <>
        <CartButton />
        <CartOrderScreen />
      </>,
      member(fetch),
    );
    // Android'de tarayıcı açılır açılmaz döner: ödeme henüz yapılmamıştır.
    await user.press(await screen.findByTestId('group-pay'));
    expect(await screen.findByTestId('group-pay')).toBeOnTheScreen();
    paid = true;
    const resumed = jest
      .mocked(AppState.addEventListener)
      .mock.calls.map(([, listener]) => listener as (state: AppStateStatus) => void);
    await act(async () => resumed.forEach((listener) => listener('active')));
    expect(await screen.findByText('Ödemeniz alındı')).toBeOnTheScreen();
    await waitFor(() => expect(screen.queryByTestId('header-cart-badge')).not.toBeOnTheScreen());
  });

  it('kuruluşun bildirimi gecikirse sonuç kendiliğinden gelir', async () => {
    let paid = false;
    const { fetch } = routes({
      [`GET /v1/checkouts/${GROUP}`]: () => ({
        status: 200,
        body: groupView({ status: paid ? 'PAID' : 'PROCESSING' }),
      }),
    });
    await renderApp(<CartOrderScreen />, member(fetch));
    expect(await screen.findByText('Ödemeniz işleniyor')).toBeOnTheScreen();
    paid = true;
    expect(await screen.findByText('Ödemeniz alındı', {}, { timeout: 6_000 })).toBeOnTheScreen();
  }, 10_000);

  it('yeniden deneme başarılıysa eski hata kalkar', async () => {
    let broken = true;
    const { fetch } = routes({
      [`GET /v1/checkouts/${GROUP}`]: () =>
        broken
          ? { status: 503, body: { code: 'x', message: 'Hizmet yok' } }
          : { status: 200, body: groupView() },
    });
    const user = userEvent.setup();
    await renderApp(<CartOrderScreen />, member(fetch));
    expect(await screen.findByTestId('group-error')).toBeOnTheScreen();
    broken = false;
    await user.press(screen.getByText('Tekrar dene'));
    expect(await screen.findByTestId('group-pay')).toBeOnTheScreen();
    expect(screen.queryByTestId('group-error')).not.toBeOnTheScreen();
  });

  const ORDER = 'tr_00000000-0000-4000-8000-0000000000d1';
  const order = (overrides: object) => ({
    ...groupView().orders[0]!,
    id: ORDER,
    role: 'buyer',
    fulfillment: 'SHIPPING',
    quantity: 1,
    digital: null,
    appointment: null,
    amounts: cartLine(1).amounts,
    deadlines: { payment: null, ship: null, autoRefund: null, approve: null },
    createdAt: '2026-12-25T09:00:00.000Z',
    payoutReview: false,
    dispute: null,
    events: [],
    shipment: null,
    address: null,
    checkoutGroupId: null,
    fromOffer: false,
    ...overrides,
  });

  it('gruptaki siparişte "Öde" sepetin tamamını gösterir ve grup ekranına gider', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: ORDER });
    const { fetch } = routes({
      [`GET /v1/orders/${ORDER}`]: () => ({
        status: 200,
        body: order({ actions: ['pay'], checkoutGroupId: GROUP }),
      }),
      // Dördüncü ürün ödemeden önce ayrıldı: sayıya girmez.
      [`GET /v1/checkouts/${GROUP}`]: () => ({
        status: 200,
        body: groupView({
          removed: 1,
          orders: [...groupView().orders, { ...groupView().orders[0]!, status: 'CANCELLED' }],
        }),
      }),
    });
    const user = userEvent.setup();
    await renderApp(<OrderScreen />, member(fetch));
    expect(await screen.findByText('Sepetin tamamını öde (3 ürün, ₺300,00)')).toBeOnTheScreen();
    expect(screen.queryByTestId('order-pay')).not.toBeOnTheScreen();
    await user.press(screen.getByTestId('order-pay-group'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/cart-order/[id]',
      params: { id: GROUP },
    });
  });

  it('tek siparişten onayla vazgeçilir; teklifliyse ayrıca uyarılır', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: ORDER });
    let open = true;
    const { fetch, calls } = routes({
      [`GET /v1/orders/${ORDER}`]: () => ({
        status: 200,
        body: order(
          open
            ? { actions: ['pay', 'abandon'], fromOffer: true }
            : { actions: [], status: 'CANCELLED' },
        ),
      }),
      [`POST /v1/orders/${ORDER}/abandon`]: () => {
        open = false;
        return { status: 200, body: {} };
      },
    });
    const user = userEvent.setup();
    await renderApp(<OrderScreen />, member(fetch));
    expect(await screen.findByTestId('order-pay')).toBeOnTheScreen();
    await user.press(screen.getByTestId('order-abandon'));
    expect(jest.mocked(Alert.alert).mock.calls[0]![1]).toMatch(/teklif/);
    await confirm();
    await waitFor(() => expect(screen.queryByTestId('order-abandon')).not.toBeOnTheScreen());
    expect(calls.some((c) => c.url === `/v1/orders/${ORDER}/abandon`)).toBe(true);
  });
});
