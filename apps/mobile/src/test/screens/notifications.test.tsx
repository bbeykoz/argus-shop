import { act, fireEvent, screen, userEvent, waitFor } from '@testing-library/react-native';
import type { NotificationView } from '@argus/types';
import { router } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { openBrowserAsync } from 'expo-web-browser';
import { useState } from 'react';
import AccountTab from '../../app/(tabs)/account';
import NotificationSettingsScreen from '../../app/notification-settings';
import NotificationsScreen from '../../app/notifications';
import { NotificationBell } from '../../components/notification-bell';
import { NotificationTaps } from '../../components/notification-taps';
import { mergeNotifications } from '../../lib/use-notifications';
import { lastSocket, sockets } from '../fake-socket';
import { fakeFetch, memoryTokens, SESSION, type FakeRoute } from '../fakes';
import { ME, renderApp } from '../render';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, [effect]),
  Stack: { Screen: () => null },
}));

function note(n: number, overrides: Partial<NotificationView> = {}): NotificationView {
  return {
    id: `tr_n${n}`,
    type: 'offerReceived',
    category: 'offers',
    values: { from: 'Mehmet', listingTitle: 'Bisiklet' },
    amount: { amountMinor: 800_00, currency: 'TRY' },
    target: { page: 'conversation', params: { id: 'tr_c1' } },
    readAt: null,
    createdAt: `2026-12-19T10:0${n}:00.000Z`,
    ...overrides,
  };
}

const TICKET: FakeRoute = () => ({
  status: 201,
  body: { ticket: `t${sockets.length}`, expiresIn: 60, path: '/v1/realtime/socket' },
});

function routes(overrides: Record<string, FakeRoute> = {}) {
  return fakeFetch({
    'GET /v1/me': () => ({ status: 200, body: ME }),
    'POST /v1/realtime/tickets': TICKET,
    'GET /v1/conversations/unread': () => ({ status: 200, body: { conversations: 0 } }),
    'GET /v1/notifications/unread': () => ({ status: 200, body: { notifications: 2 } }),
    'GET /v1/notifications': (call) =>
      call.url.includes('before=')
        ? {
            status: 200,
            body: {
              items: [note(1, { readAt: '2026-12-19T11:00:00.000Z' })],
              nextBefore: null,
              unread: 2,
            },
          }
        : {
            status: 200,
            body: {
              items: [
                note(3),
                note(2, {
                  type: 'orderShipped',
                  category: 'orders',
                  values: { listingTitle: 'Ayakkabı' },
                  amount: null,
                  target: { page: 'order', params: { id: 'tr_o9' } },
                }),
              ],
              nextBefore: 'tr_n2',
              unread: 2,
            },
          },
    'POST /v1/notifications/tr_n3/read': () => ({ status: 204 }),
    'POST /v1/notifications/tr_n2/read': () => ({ status: 204 }),
    'POST /v1/notifications/read-all': () => ({ status: 204 }),
    ...overrides,
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  sockets.length = 0;
});

describe('mergeNotifications', () => {
  it('kimliğe göre tekil, yeniden eskiye', () => {
    const merged = mergeNotifications([note(1), note(2)], [note(3), note(2, { readAt: 'x' })]);
    expect(merged.map((n) => n.id)).toEqual(['tr_n3', 'tr_n2', 'tr_n1']);
    expect(merged[1]?.readAt).toBe('x');
  });
});

describe('Bildirimler', () => {
  it('metni üretir, dokununca okur ve hedefi açar; sayfalar, tümünü okur', async () => {
    const { fetch, calls } = routes();
    const user = userEvent.setup();
    await renderApp(<NotificationsScreen />, { tokens: memoryTokens(SESSION), fetch });

    expect(await screen.findByText('Yeni teklif')).toBeOnTheScreen();
    expect(screen.getByText('Mehmet, "Bisiklet" için ₺800,00 teklif etti.')).toBeOnTheScreen();
    expect(screen.getByTestId('notification-unread-tr_n3')).toBeOnTheScreen();

    await user.press(screen.getByTestId('notification-tr_n3'));
    expect(router.push).toHaveBeenCalledWith('/conversation/tr_c1');
    expect(screen.queryByTestId('notification-unread-tr_n3')).not.toBeOnTheScreen();
    await waitFor(() =>
      expect(
        calls.some((c) => c.method === 'POST' && c.url === '/v1/notifications/tr_n3/read'),
      ).toBe(true),
    );

    // Sipariş sayfası uygulamada yok: sitede açılır.
    await user.press(screen.getByTestId('notification-tr_n2'));
    expect(openBrowserAsync).toHaveBeenCalledWith(
      'http://tr.localhost:3000/tr/hesabim/siparisler/tr_o9',
    );

    await act(async () => {
      screen.getByTestId('notifications-list').props.onEndReached();
    });
    expect(await screen.findByTestId('notification-tr_n1')).toBeOnTheScreen();

    await user.press(screen.getByTestId('notifications-settings'));
    expect(router.push).toHaveBeenCalledWith('/notification-settings');
  });

  it('tümünü okundu yapar; hata gösterilir', async () => {
    let fail = true;
    const { fetch } = routes({
      'POST /v1/notifications/read-all': () =>
        fail ? { status: 500, body: { code: 'x', message: 'Sunucu hatası.' } } : { status: 204 },
    });
    const user = userEvent.setup();
    await renderApp(<NotificationsScreen />, { tokens: memoryTokens(SESSION), fetch });
    await user.press(await screen.findByTestId('notifications-read-all'));
    expect(await screen.findByTestId('notifications-error')).toHaveTextContent('Sunucu hatası.');
    fail = false;
    await user.press(screen.getByTestId('notifications-read-all'));
    await waitFor(() =>
      expect(screen.queryByTestId('notifications-read-all')).not.toBeOnTheScreen(),
    );
    expect(screen.queryByTestId('notification-unread-tr_n3')).not.toBeOnTheScreen();
  });

  it('boş liste; yeni bildirim canlı gelir, zil rozeti güncellenir', async () => {
    const { fetch } = routes({
      'GET /v1/notifications': () => ({
        status: 200,
        body: { items: [], nextBefore: null, unread: 0 },
      }),
    });
    await renderApp(
      <>
        <NotificationBell />
        <NotificationsScreen />
      </>,
      { tokens: memoryTokens(SESSION), fetch, realtime: true },
    );
    expect(await screen.findByTestId('notifications-empty')).toBeOnTheScreen();
    expect(await screen.findByTestId('header-bell-badge')).toHaveTextContent('2');
    await waitFor(() => expect(lastSocket()).toBeDefined());
    await act(async () => lastSocket().open());
    await act(async () =>
      lastSocket().serverEmit('notification:new', { notification: note(4), unread: 3 }),
    );
    expect(await screen.findByTestId('notification-tr_n4')).toBeOnTheScreen();
    expect(screen.getByTestId('header-bell-badge')).toHaveTextContent('3');
    await act(async () => lastSocket().serverEmit('notification:read', { unread: 0 }));
    expect(screen.queryByTestId('header-bell-badge')).not.toBeOnTheScreen();

    const user = userEvent.setup();
    await user.press(screen.getByTestId('header-bell'));
    expect(router.push).toHaveBeenCalledWith('/notifications');
  });

  it('liste yüklenemezse hata', async () => {
    const { fetch } = routes({
      'GET /v1/notifications': () => ({
        status: 500,
        body: { code: 'x', message: 'Yüklenemedi.' },
      }),
    });
    await renderApp(<NotificationsScreen />, { tokens: memoryTokens(SESSION), fetch });
    expect(await screen.findByTestId('notifications-error')).toHaveTextContent('Yüklenemedi.');
  });
});

const MATRIX = {
  categories: [
    {
      category: 'offers',
      channels: [
        { channel: 'inApp', enabled: true, locked: false },
        { channel: 'email', enabled: true, locked: false },
        { channel: 'push', enabled: true, locked: false },
      ],
    },
    {
      category: 'security',
      channels: [
        { channel: 'inApp', enabled: true, locked: true },
        { channel: 'sms', enabled: false, locked: false },
      ],
    },
  ],
  quietHours: { start: '22:00', end: '08:00' },
  smsDailyLimit: 5,
  emailVerified: true,
  phoneVerified: false,
  pushDevices: 0,
};

describe('Bildirim ayarları', () => {
  it('tercihi kaydeder; hata olursa geri alır; kilitli ve doğrulanmamış kanal kapalı', async () => {
    let fail = false;
    const { fetch, calls } = routes({
      'GET /v1/notifications/preferences': () => ({ status: 200, body: MATRIX }),
      'PUT /v1/notifications/preferences': () =>
        fail ? { status: 400, body: { code: 'x', message: 'Kaydedilemedi.' } } : { status: 204 },
    });
    await renderApp(<NotificationSettingsScreen />, {
      tokens: memoryTokens(SESSION),
      fetch,
      push: true,
    });
    const offersPush = await screen.findByTestId('pref-offers-push');
    expect(screen.getByTestId('pref-security-inApp').props.disabled).toBe(true);
    expect(screen.getByTestId('pref-security-sms').props.disabled).toBe(true);
    expect(
      screen.getByText('SMS bildirimleri için telefon numaranızı doğrulayın.'),
    ).toBeOnTheScreen();

    await fireEvent(offersPush, 'valueChange', false);
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({
      category: 'offers',
      channel: 'push',
      enabled: false,
    });
    expect(screen.getByTestId('pref-offers-push').props.value).toBe(false);

    fail = true;
    await fireEvent(screen.getByTestId('pref-offers-email'), 'valueChange', false);
    expect(await screen.findByTestId('notification-settings-save-error')).toHaveTextContent(
      'Kaydedilemedi.',
    );
    expect(screen.getByTestId('pref-offers-email').props.value).toBe(true);
  });

  it('push kartı: izin sorulmadıysa açar; açıksa bilgi', async () => {
    const { fetch, calls } = routes({
      'GET /v1/notifications/preferences': () => ({ status: 200, body: MATRIX }),
      'POST /v1/devices': () => ({ status: 201, body: { id: 'tr_d1' } }),
    });
    const user = userEvent.setup();
    await renderApp(<NotificationSettingsScreen />, {
      tokens: memoryTokens(SESSION),
      fetch,
      push: true,
    });
    await user.press(await screen.findByTestId('push-enable'));
    expect(Notifications.requestPermissionsAsync).toHaveBeenCalled();
    expect(await screen.findByTestId('push-on')).toBeOnTheScreen();
    expect(calls.some((c) => c.url === '/v1/devices')).toBe(true);
  });

  it('push kullanılamıyorsa bilgi; tercihler yüklenemezse tekrar dene', async () => {
    let fail = true;
    const { fetch } = routes({
      'GET /v1/notifications/preferences': () =>
        fail
          ? { status: 500, body: { code: 'x', message: 'Hata.' } }
          : { status: 200, body: MATRIX },
    });
    const user = userEvent.setup();
    await renderApp(<NotificationSettingsScreen />, { tokens: memoryTokens(SESSION), fetch });
    expect(await screen.findByTestId('notification-settings-error')).toBeOnTheScreen();
    fail = false;
    await user.press(screen.getByText('Tekrar dene'));
    expect(await screen.findByTestId('push-unavailable')).toBeOnTheScreen();
  });
});

describe('Push dokunma', () => {
  it('bildirime dokununca hedef açılır, aynı yanıt bir kez', async () => {
    const response = {
      actionIdentifier: 'expo.modules.notifications.actions.DEFAULT',
      notification: {
        request: {
          identifier: 'r1',
          content: { data: { url: 'x', page: 'conversation', params: { id: 'tr_c7' } } },
        },
      },
    };
    // Her çizimde yeni nesne: aynı kimlikli yanıt ikinci kez açılmamalı.
    jest
      .mocked(Notifications.useLastNotificationResponse)
      .mockImplementation(() => ({ ...response }) as never);
    let bump: () => void = () => undefined;
    function Host() {
      const [n, setN] = useState(0);
      bump = () => setN(n + 1);
      return <NotificationTaps />;
    }
    const { fetch } = routes();
    const view = await renderApp(<Host />, { tokens: memoryTokens(SESSION), fetch });
    expect(router.push).toHaveBeenCalledWith('/conversation/tr_c7');
    expect(Notifications.clearLastNotificationResponse).toHaveBeenCalled();
    await act(async () => bump());
    expect(router.push).toHaveBeenCalledTimes(1);
    jest.mocked(Notifications.useLastNotificationResponse).mockImplementation(() => undefined);
    await view.unmount();
  });
});

describe('Hesap', () => {
  it('bildirim ve ayar satırları', async () => {
    const { fetch } = routes();
    const user = userEvent.setup();
    await renderApp(<AccountTab />, { tokens: memoryTokens(SESSION), fetch, realtime: true });
    expect(await screen.findByText('Bildirimler, 2 okunmamış')).toBeOnTheScreen();
    await user.press(screen.getByTestId('account-notifications'));
    expect(router.push).toHaveBeenCalledWith('/notifications');
    await user.press(screen.getByTestId('account-notification-settings'));
    expect(router.push).toHaveBeenCalledWith('/notification-settings');
  });
});
