import { act, screen, userEvent, waitFor } from '@testing-library/react-native';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Linking, Text } from 'react-native';
import { fakeFetch, memoryTokens, SESSION } from '../test/fakes';
import { ME, renderApp } from '../test/render';
import {
  foregroundBehavior,
  pushPermission,
  setActiveConversation,
  usePush,
  type Push,
} from './push';
import { useSession } from './session';
import { pushStore } from './storage';

const permissions = jest.mocked(Notifications.getPermissionsAsync);
const request = jest.mocked(Notifications.requestPermissionsAsync);
const TOKEN = 'ExponentPushToken[abcdefghijkl]';

function routes() {
  return fakeFetch({
    'GET /v1/me': () => ({ status: 200, body: ME }),
    'POST /v1/devices': () => ({ status: 201, body: { id: 'tr_d1' } }),
    'DELETE /v1/devices/tr_d1': () => ({ status: 204 }),
    'POST /v1/auth/logout': () => ({ status: 204 }),
  });
}

let push: Push;
let logout: () => Promise<void>;
function Probe() {
  push = usePush();
  logout = useSession().logout;
  return <Text testID="permission">{push.permission}</Text>;
}

beforeEach(() => {
  jest.clearAllMocks();
  setActiveConversation(null);
  (Device as { isDevice: boolean }).isDevice = true;
  permissions.mockResolvedValue({ granted: false, canAskAgain: true } as never);
});

describe('pushPermission', () => {
  it('simülatörde kullanılamaz; izin durumları', async () => {
    (Device as { isDevice: boolean }).isDevice = false;
    expect(await pushPermission()).toBe('unavailable');
    (Device as { isDevice: boolean }).isDevice = true;
    expect(await pushPermission()).toBe('undetermined');
    permissions.mockResolvedValueOnce({ granted: false, canAskAgain: false } as never);
    expect(await pushPermission()).toBe('denied');
    permissions.mockResolvedValueOnce({ granted: true, canAskAgain: true } as never);
    expect(await pushPermission()).toBe('granted');
  });
});

describe('foregroundBehavior', () => {
  it('açık sohbetin push’u önplanda gösterilmez', () => {
    const data = { page: 'conversation', params: { id: 'tr_c1' } };
    expect(foregroundBehavior(data).shouldShowBanner).toBe(true);
    setActiveConversation('tr_c1');
    expect(foregroundBehavior(data)).toMatchObject({
      shouldShowBanner: false,
      shouldShowList: false,
    });
    expect(foregroundBehavior({ page: 'notifications' }).shouldShowBanner).toBe(true);
  });
});

describe('PushProvider', () => {
  it('izin varsa oturum açılınca cihazı kaydeder, çıkışta siler', async () => {
    permissions.mockResolvedValue({ granted: true, canAskAgain: true } as never);
    const { fetch, calls } = routes();
    await renderApp(<Probe />, { tokens: memoryTokens(SESSION), fetch, push: true });
    expect(await screen.findByText('granted')).toBeOnTheScreen();
    await waitFor(() =>
      expect(calls.find((c) => c.url === '/v1/devices')?.body).toEqual({
        platform: 'IOS',
        token: TOKEN,
      }),
    );
    await waitFor(async () => expect(await pushStore.deviceId()).toBe('tr_d1'));
    expect(Notifications.setBadgeCountAsync).toHaveBeenCalledWith(0);

    await act(() => logout());
    expect(calls.some((c) => c.method === 'DELETE' && c.url === '/v1/devices/tr_d1')).toBe(true);
    expect(await pushStore.deviceId()).toBeNull();
  });

  it('öneri bir kez gösterilir; "Şimdi değil" izni sormaz, açınca kaydeder', async () => {
    const { fetch, calls } = routes();
    const user = userEvent.setup();
    await renderApp(<Probe />, { tokens: memoryTokens(SESSION), fetch, push: true });
    expect(await screen.findByText('undetermined')).toBeOnTheScreen();

    await act(async () => push.suggest());
    await user.press(await screen.findByTestId('push-prompt-later'));
    expect(request).not.toHaveBeenCalled();
    await act(async () => push.suggest());
    await waitFor(() => expect(screen.queryByTestId('push-prompt')).not.toBeOnTheScreen());

    await act(async () => {
      expect(await push.enable()).toBe('granted');
    });
    expect(request).toHaveBeenCalledTimes(1);
    expect(calls.filter((c) => c.url === '/v1/devices')).toHaveLength(1);
  });

  it('öneriden açılır; ret sonrası ayarlar', async () => {
    const { fetch, calls } = routes();
    const user = userEvent.setup();
    await renderApp(<Probe />, { tokens: memoryTokens(SESSION), fetch, push: true });
    await screen.findByText('undetermined');
    await act(async () => push.suggest());
    await user.press(await screen.findByTestId('push-prompt-allow'));
    await waitFor(() => expect(calls.some((c) => c.url === '/v1/devices')).toBe(true));

    request.mockResolvedValueOnce({ granted: false, canAskAgain: false } as never);
    permissions.mockResolvedValue({ granted: false, canAskAgain: true } as never);
    await act(async () => {
      expect(await push.enable()).toBe('denied');
    });
    expect(screen.getByText('denied')).toBeOnTheScreen();
    const settings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    push.openSettings();
    expect(settings).toHaveBeenCalled();
  });

  it('token alınamazsa veya API reddederse kayıt yok', async () => {
    permissions.mockResolvedValue({ granted: true, canAskAgain: true } as never);
    jest.mocked(Notifications.getExpoPushTokenAsync).mockRejectedValueOnce(new Error('no'));
    const { fetch, calls } = routes();
    await renderApp(<Probe />, { tokens: memoryTokens(SESSION), fetch, push: true });
    await screen.findByText('granted');
    await act(async () => {
      await push.enable();
    });
    expect(calls.filter((c) => c.url === '/v1/devices')).toHaveLength(1);
  });
});
