import { act, fireEvent, screen, userEvent, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import { Alert } from 'react-native';
import OrdersTab from '../../app/(tabs)/orders';
import PostTab from '../../app/(tabs)/post';
import OrderScreen from '../../app/order/[id]';
import type { OrderDetail, OrderSummary } from '../../lib/api/order-types';
import { fakeFetch, memoryTokens, SESSION, type FakeRoute } from '../fakes';
import { ME, renderApp } from '../render';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, [effect]),
  Stack: { Screen: () => null },
}));

const ID = 'tr_00000000-0000-4000-8000-0000000000a1';
const TRY = (amountMinor: number) => ({ amountMinor, currency: 'TRY' as const });

function summary(n: number, overrides: Partial<OrderSummary> = {}): OrderSummary {
  return {
    id: n === 1 ? ID : `tr_00000000-0000-4000-8000-0000000000b${n}`,
    role: 'buyer',
    status: 'PAID',
    fulfillment: 'SHIPPING',
    quantity: 1,
    digital: null,
    listing: { id: `l${n}`, title: `Ürün ${n}` },
    appointment: null,
    amounts: {
      item: TRY(1000_00),
      multiBuy: TRY(0),
      shipping: TRY(50_00),
      shippingPayer: 'BUYER',
      buyerServiceFee: TRY(20_00),
      buyerTotal: TRY(1070_00),
      sellerCommission: TRY(80_00),
      sellerShipping: TRY(0),
      sellerNet: TRY(920_00),
    },
    deadlines: {
      payment: null,
      ship: '2026-12-24T10:00:00.000Z',
      autoRefund: null,
      approve: null,
    },
    paidAt: '2026-12-20T10:00:00.000Z',
    shippedAt: null,
    deliveredAt: null,
    completedAt: null,
    cancelledAt: null,
    createdAt: '2026-12-20T09:00:00.000Z',
    actions: [],
    payoutReview: false,
    ...overrides,
  };
}

function detail(overrides: Partial<OrderDetail> = {}): OrderDetail {
  return {
    ...summary(1),
    dispute: null,
    events: [
      {
        event: 'paid',
        from: 'PENDING_PAYMENT',
        to: 'PAID',
        actor: 'SYSTEM',
        createdAt: '2026-12-20T10:00:00.000Z',
      },
    ],
    shipment: null,
    address: null,
    ...overrides,
  };
}

function routes(overrides: Record<string, FakeRoute> = {}, me: unknown = ME) {
  return fakeFetch({
    'GET /v1/me': () => ({ status: 200, body: me }),
    'GET /v1/orders': (call) =>
      call.url.includes('cursor=')
        ? { status: 200, body: { items: [summary(3)], nextCursor: null } }
        : call.url.includes('role=seller')
          ? { status: 200, body: { items: [], nextCursor: null } }
          : {
              status: 200,
              body: {
                items: [summary(1, { actions: ['approved'] }), summary(2, { status: 'COMPLETED' })],
                nextCursor: 'c1',
              },
            },
    ...overrides,
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useLocalSearchParams).mockReturnValue({ id: ID });
});

describe('Siparişler sekmesi', () => {
  it('alışlar, sayfalama, satışlar boş; satıra dokununca ayrıntı', async () => {
    const { fetch, calls } = routes();
    const user = userEvent.setup();
    await renderApp(<OrdersTab />, { tokens: memoryTokens(SESSION), fetch });
    expect(await screen.findByText('Ürün 1')).toBeOnTheScreen();
    expect(screen.getAllByText('₺1.070,00')).toHaveLength(2);
    expect(screen.getByText('Sıra sizde')).toBeOnTheScreen();
    await act(async () => {
      screen.getByTestId('orders-list').props.onEndReached();
    });
    expect(await screen.findByText('Ürün 3')).toBeOnTheScreen();
    expect(calls.some((c) => c.url === '/v1/orders?role=buyer&cursor=c1')).toBe(true);

    await user.press(screen.getByTestId(`order-${ID}`));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/order/[id]', params: { id: ID } });

    await user.press(screen.getByTestId('orders-tab-seller'));
    expect(await screen.findByTestId('orders-empty')).toHaveTextContent('Henüz bir satışınız yok.');
  });

  it('oturum yoksa giriş; liste yüklenemezse hata', async () => {
    const user = userEvent.setup();
    const first = await renderApp(<OrdersTab />, {
      tokens: memoryTokens(),
      fetch: routes().fetch,
    });
    await user.press(await screen.findByTestId('orders-login'));
    expect(router.push).toHaveBeenCalledWith('/login');
    await first.unmount();

    const { fetch } = routes({
      'GET /v1/orders': () => ({ status: 500, body: { code: 'x', message: 'Yüklenemedi.' } }),
    });
    await renderApp(<OrdersTab />, { tokens: memoryTokens(SESSION), fetch });
    expect(await screen.findByTestId('orders-error')).toHaveTextContent('Yüklenemedi.');
  });

  it('yaptırım bandı ve kapalı ilan verme', async () => {
    const suspended = { ...ME, status: 'SUSPENDED', statusUntil: null };
    const user = userEvent.setup();
    const first = await renderApp(<OrdersTab />, {
      tokens: memoryTokens(SESSION),
      fetch: routes({}, suspended).fetch,
    });
    expect(await screen.findByTestId('standing-banner')).toHaveTextContent(/askıda/);
    await user.press(screen.getByTestId('standing-details'));
    expect(openBrowserAsync).toHaveBeenCalledWith(
      'http://tr.localhost:3000/tr/hesabim/yaptirimlar',
    );
    await first.unmount();

    await renderApp(<PostTab />, {
      tokens: memoryTokens(SESSION),
      fetch: routes(
        {},
        {
          ...ME,
          status: 'RESTRICTED',
          statusUntil: '2027-01-10T10:00:00.000Z',
          phoneVerified: true,
        },
      ).fetch,
    });
    expect(await screen.findByTestId('standing-banner')).toHaveTextContent(/kısıtlı/);
    expect(screen.queryByTestId('post-camera')).not.toBeOnTheScreen();
  });
});

describe('Sipariş ayrıntısı', () => {
  it('alıcı: öder (kuruluş sayfası), onaylar; tutar ve geçmiş', async () => {
    let current = detail({
      status: 'PENDING_PAYMENT',
      actions: ['pay', 'cancelledByBuyer'],
      deadlines: {
        payment: '2026-12-20T11:00:00.000Z',
        ship: null,
        autoRefund: null,
        approve: null,
      },
    });
    const { fetch, calls } = routes({
      [`GET /v1/orders/${ID}`]: () => ({ status: 200, body: current }),
      [`POST /v1/orders/${ID}/pay`]: () => {
        current = detail({ actions: [] });
        return { status: 200, body: { paymentId: 'p1', redirectUrl: 'https://pay.example/s/1' } };
      },
    });
    const user = userEvent.setup();
    await renderApp(<OrderScreen />, { tokens: memoryTokens(SESSION), fetch });
    expect(await screen.findByTestId('order-status')).toHaveTextContent('Ödeme bekleniyor');
    expect(screen.getByTestId('order-deadline')).toHaveTextContent(/Ödemeyi .* tamamlayın/);
    expect(screen.getByTestId('order-amounts')).toHaveTextContent(/Hizmet bedeli/);
    expect(screen.getByTestId('order-events')).toHaveTextContent(/Ödeme alındı/);

    await user.press(screen.getByTestId('order-pay'));
    expect(openBrowserAsync).toHaveBeenCalledWith('https://pay.example/s/1');
    expect(await screen.findByText('Ödendi, bloke')).toBeOnTheScreen();
    expect(calls.filter((c) => c.url === `/v1/orders/${ID}`).length).toBeGreaterThanOrEqual(2);
  });

  it('onay ve iptal onay ister; hata gösterilir', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    let fail = true;
    const { fetch, calls } = routes({
      [`GET /v1/orders/${ID}`]: () => ({
        status: 200,
        body: detail({ status: 'DELIVERED', actions: ['approved', 'issueReported'] }),
      }),
      [`POST /v1/orders/${ID}/approve`]: () =>
        fail
          ? { status: 409, body: { code: 'x', message: 'Geçersiz geçiş.' } }
          : { status: 200, body: summary(1) },
    });
    const user = userEvent.setup();
    await renderApp(<OrderScreen />, { tokens: memoryTokens(SESSION), fetch });
    await user.press(await screen.findByTestId('order-approve'));
    const buttons = alert.mock.calls[0]?.[2] ?? [];
    await act(async () => buttons[1]?.onPress?.());
    expect(await screen.findByTestId('order-action-error')).toHaveTextContent('Geçersiz geçiş.');
    fail = false;
    await user.press(screen.getByTestId('order-approve'));
    await act(async () => (alert.mock.calls[1]?.[2] ?? [])[1]?.onPress?.());
    await waitFor(() => expect(screen.queryByTestId('order-action-error')).not.toBeOnTheScreen());
    expect(calls.filter((c) => c.url === `/v1/orders/${ID}/approve`)).toHaveLength(2);

    // Sorun bildirme sitede.
    await user.press(screen.getByTestId('order-site'));
    expect(openBrowserAsync).toHaveBeenCalledWith(
      `http://tr.localhost:3000/tr/hesabim/siparisler/${ID}`,
    );
  });

  it('satıcı: takip numarasıyla kargolar; geçersiz numara reddedilir; kargo ve adres görünür', async () => {
    let current = detail({
      role: 'seller',
      actions: ['ship', 'cancelledBySeller'],
      address: {
        kind: 'ADDRESS',
        fullName: 'Ayşe Yılmaz',
        phone: '+905551112233',
        line: 'Bağdat Cd. 1',
        neighborhood: 'Caddebostan',
      },
    });
    const { fetch, calls } = routes({
      [`GET /v1/orders/${ID}`]: () => ({ status: 200, body: current }),
      [`POST /v1/orders/${ID}/shipment`]: () => {
        current = detail({
          role: 'seller',
          status: 'SHIPPED',
          shipment: {
            carrier: 'aras',
            mode: 'MANUAL',
            status: 'IN_TRANSIT',
            trackingNumber: 'AB123456',
            shipmentCode: null,
            labelUrl: null,
            events: [
              {
                status: 'IN_TRANSIT',
                location: 'İstanbul',
                occurredAt: '2026-12-21T10:00:00.000Z',
              },
            ],
          },
        });
        return { status: 200, body: {} };
      },
    });
    const user = userEvent.setup();
    await renderApp(<OrderScreen />, { tokens: memoryTokens(SESSION), fetch });
    expect(await screen.findByTestId('order-address')).toHaveTextContent(/Ayşe Yılmaz/);
    expect(screen.getByTestId('order-amounts')).toHaveTextContent(/Size geçecek/);

    await user.press(screen.getByTestId('order-ship'));
    await user.press(screen.getByTestId('ship-mode-MANUAL'));
    await user.press(screen.getByTestId('ship-carrier-aras'));
    await user.type(screen.getByTestId('ship-tracking'), '12');
    await user.press(screen.getByTestId('ship-submit'));
    expect(screen.getByText('Biçim geçersiz.')).toBeOnTheScreen();

    await user.clear(screen.getByTestId('ship-tracking'));
    await user.type(screen.getByTestId('ship-tracking'), 'AB123456');
    await user.press(screen.getByTestId('ship-submit'));
    expect(await screen.findByTestId('order-shipment')).toHaveTextContent(/Yolda/);
    expect(calls.find((c) => c.url === `/v1/orders/${ID}/shipment`)?.body).toEqual({
      mode: 'MANUAL',
      carrier: 'aras',
      trackingNumber: 'AB123456',
    });
    expect(screen.getByTestId('tracking-number')).toHaveTextContent('AB123456');
  });

  it('satıcı: kapıda ödemede yalnızca gönderi kodu; API hatası sayfada', async () => {
    // Kapıda ödeme BG marketinde (Econt, Speedy).
    const { fetch, calls } = routes(
      {
        [`GET /v1/orders/${ID}`]: () => ({
          status: 200,
          body: detail({
            role: 'seller',
            status: 'AWAITING_SHIPMENT',
            fulfillment: 'CASH_ON_DELIVERY',
            actions: ['ship'],
          }),
        }),
        [`POST /v1/orders/${ID}/shipment`]: () => ({
          status: 409,
          body: { code: 'x', message: 'Kargo firması kullanılamıyor.' },
        }),
      },
      { ...ME, market: 'BG' },
    );
    const user = userEvent.setup();
    await renderApp(<OrderScreen />, { tokens: memoryTokens(SESSION), fetch });
    await user.press(await screen.findByTestId('order-ship'));
    expect(screen.queryByTestId('ship-mode-MANUAL')).not.toBeOnTheScreen();
    await user.press(screen.getByTestId('ship-submit'));
    expect(await screen.findByTestId('ship-error')).toHaveTextContent(
      'Kargo firması kullanılamıyor.',
    );
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      mode: 'PLATFORM',
      carrier: 'econt',
    });
  });

  it('elden teslim: satıcı kodu gösterir ve yeniler', async () => {
    const { fetch, calls } = routes({
      [`GET /v1/orders/${ID}`]: () => ({
        status: 200,
        body: detail({ role: 'seller', fulfillment: 'PICKUP', actions: ['handoverCode'] }),
      }),
      [`GET /v1/orders/${ID}/handover-code`]: () => ({
        status: 200,
        body: { pin: '123456', qr: `ARGUS-HO:${ID}:123456`, attemptsLeft: 5 },
      }),
      [`POST /v1/orders/${ID}/handover-code/rotate`]: () => ({
        status: 200,
        body: { pin: '654321', qr: `ARGUS-HO:${ID}:654321`, attemptsLeft: 5 },
      }),
    });
    const user = userEvent.setup();
    await renderApp(<OrderScreen />, { tokens: memoryTokens(SESSION), fetch });
    expect(await screen.findByTestId('handover-pin')).toHaveTextContent('123 456');
    expect(screen.getByTestId('qr').props.accessibilityValue.text).toBe(`ARGUS-HO:${ID}:123456`);
    await user.press(screen.getByTestId('handover-rotate'));
    expect(await screen.findByText('654 321')).toBeOnTheScreen();
    expect(calls.some((c) => c.url.endsWith('/handover-code/rotate'))).toBe(true);
  });

  it('elden teslim: alıcı kodu yazar veya QR okutur', async () => {
    const { fetch, calls } = routes({
      [`GET /v1/orders/${ID}`]: () => ({
        status: 200,
        body: detail({ fulfillment: 'PICKUP', actions: ['handover'] }),
      }),
      [`POST /v1/orders/${ID}/handover`]: (call) =>
        (call.body as { code: string }).code === '111111'
          ? { status: 422, body: { code: 'x', message: 'Kod yanlış. 4 deneme hakkınız kaldı.' } }
          : { status: 200, body: {} },
    });
    const user = userEvent.setup();
    await renderApp(<OrderScreen />, { tokens: memoryTokens(SESSION), fetch });
    await user.type(await screen.findByTestId('handover-pin-input'), '12');
    await user.press(screen.getByTestId('handover-submit'));
    expect(screen.getByText('6 haneli kodu veya QR içeriğini girin.')).toBeOnTheScreen();

    await user.clear(screen.getByTestId('handover-pin-input'));
    await user.type(screen.getByTestId('handover-pin-input'), '111 111');
    await user.press(screen.getByTestId('handover-submit'));
    expect(await screen.findByTestId('order-action-error')).toHaveTextContent(/Kod yanlış/);

    await user.press(screen.getByTestId('handover-scan'));
    const camera = await screen.findByTestId('qr-camera');
    await fireEvent(camera, 'barcodeScanned', { data: 'başka bir QR' });
    expect(screen.getByTestId('qr-scanner')).toBeOnTheScreen();
    await fireEvent(camera, 'barcodeScanned', { data: `ARGUS-HO:${ID}:222222` });
    await waitFor(() =>
      expect(calls.filter((c) => c.url.endsWith('/handover')).at(-1)?.body).toEqual({
        code: `ARGUS-HO:${ID}:222222`,
      }),
    );
  });

  it('bulunamadı ve geçici hata', async () => {
    const first = await renderApp(<OrderScreen />, {
      tokens: memoryTokens(SESSION),
      fetch: routes({
        [`GET /v1/orders/${ID}`]: () => ({ status: 404, body: { code: 'x', message: 'yok' } }),
      }).fetch,
    });
    expect(await screen.findByTestId('order-error')).toHaveTextContent('Sipariş bulunamadı.');
    await first.unmount();

    let fail = true;
    const user = userEvent.setup();
    await renderApp(<OrderScreen />, {
      tokens: memoryTokens(SESSION),
      fetch: routes({
        [`GET /v1/orders/${ID}`]: () =>
          fail
            ? { status: 500, body: { code: 'x', message: 'Sunucu hatası.' } }
            : { status: 200, body: detail() },
      }).fetch,
    });
    expect(await screen.findByTestId('order-error')).toHaveTextContent('Sunucu hatası.');
    fail = false;
    await user.press(screen.getByText('Tekrar dene'));
    expect(await screen.findByTestId('order-status')).toBeOnTheScreen();
  });
});
