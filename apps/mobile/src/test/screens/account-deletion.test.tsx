import { screen, userEvent, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Alert } from 'react-native';
import AccountTab from '../../app/(tabs)/account';
import DeleteAccount from '../../app/delete-account';
import { fakeFetch, memoryTokens, SESSION, type FakeRoute } from '../fakes';
import { ME, renderApp } from '../render';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, [effect]),
  Stack: { Screen: () => null },
}));

const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);

beforeEach(() => jest.clearAllMocks());

function routes(me: object, extra: Record<string, FakeRoute> = {}) {
  return fakeFetch({
    'GET /v1/me': () => ({ status: 200, body: me }),
    'POST /v1/auth/logout': () => ({ status: 204 }),
    ...extra,
  });
}

describe('Hesap silme ekranı', () => {
  it('onay kutusu işaretlenmeden istek göndermez', async () => {
    const user = userEvent.setup();
    const { fetch, calls } = routes(ME);
    await renderApp(<DeleteAccount />, { tokens: memoryTokens(SESSION), fetch });

    await user.type(await screen.findByLabelText('Şifre'), 'parola-12345');
    await user.press(screen.getByRole('button', { name: 'Hesabımı kalıcı olarak sil' }));

    expect(await screen.findByText('Devam etmek için onay kutusunu işaretle.')).toBeOnTheScreen();
    expect(calls.some((call) => call.url === '/v1/me/delete')).toBe(false);
  });

  it('şifreyle silme talebini gönderir, oturumu kapatır ve tarihi bildirir', async () => {
    const user = userEvent.setup();
    const tokens = memoryTokens(SESSION);
    const { fetch, calls } = routes(ME, {
      'POST /v1/me/delete': () => ({
        status: 202,
        body: { status: 'scheduled', scheduledFor: '2027-01-22T10:00:00.000Z' },
      }),
    });
    await renderApp(<DeleteAccount />, { tokens, fetch });

    expect(screen.queryByLabelText('İki adımlı doğrulama kodu')).not.toBeOnTheScreen();
    await user.type(await screen.findByLabelText('Şifre'), 'parola-12345');
    await user.press(
      screen.getByRole('checkbox', { name: 'Hesabımın ve verilerimin silineceğini anladım.' }),
    );
    await user.press(screen.getByRole('button', { name: 'Hesabımı kalıcı olarak sil' }));

    await waitFor(() => expect(alert).toHaveBeenCalled());
    expect(calls.find((call) => call.url === '/v1/me/delete')?.body).toEqual({
      password: 'parola-12345',
    });
    expect(alert.mock.calls[0]?.[1]).toContain('22.01.2027');
    expect(tokens.current()).toBeNull();
  });

  it('2FA açıksa kodu da gönderir ve API hatasını gösterir', async () => {
    const user = userEvent.setup();
    const { fetch, calls } = routes(
      { ...ME, twoFactorEnabled: true },
      {
        'POST /v1/me/delete': () => ({
          status: 403,
          body: {
            code: 'profile.errors.invalidSecondFactor',
            message: 'Doğrulama kodu hatalı.',
          },
        }),
      },
    );
    await renderApp(<DeleteAccount />, { tokens: memoryTokens(SESSION), fetch });

    await user.type(await screen.findByLabelText('Şifre'), 'parola-12345');
    await user.type(screen.getByLabelText('İki adımlı doğrulama kodu'), '123456');
    await user.press(
      screen.getByRole('checkbox', { name: 'Hesabımın ve verilerimin silineceğini anladım.' }),
    );
    await user.press(screen.getByRole('button', { name: 'Hesabımı kalıcı olarak sil' }));

    expect(await screen.findByText('Doğrulama kodu hatalı.')).toBeOnTheScreen();
    expect(calls.find((call) => call.url === '/v1/me/delete')?.body).toEqual({
      password: 'parola-12345',
      code: '123456',
    });
    expect(alert).not.toHaveBeenCalled();
  });
});

describe('Hesap sekmesinde silme', () => {
  it('silme ekranına bağlantı verir', async () => {
    const user = userEvent.setup();
    const { fetch } = routes(ME);
    await renderApp(<AccountTab />, { tokens: memoryTokens(SESSION), fetch });

    await user.press(await screen.findByTestId('settings-delete-account'));

    expect(router.push).toHaveBeenCalledWith('/delete-account');
  });

  it('bekleyen silmeyi gösterir ve iptal eder', async () => {
    const user = userEvent.setup();
    let me: object = {
      ...ME,
      status: 'PENDING_DELETION',
      deletionScheduledFor: '2027-01-22T10:00:00.000Z',
    };
    const { fetch, calls } = fakeFetch({
      'GET /v1/me': () => ({ status: 200, body: me }),
      'POST /v1/me/delete/cancel': () => {
        me = ME;
        return { status: 204 };
      },
    });
    await renderApp(<AccountTab />, { tokens: memoryTokens(SESSION), fetch });

    expect(await screen.findByTestId('account-deletion-pending')).toHaveTextContent(/22\.01\.2027/);
    expect(screen.queryByTestId('settings-delete-account')).not.toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Silmeyi iptal et' }));

    await waitFor(() =>
      expect(screen.queryByTestId('account-deletion-pending')).not.toBeOnTheScreen(),
    );
    expect(calls.some((call) => call.url === '/v1/me/delete/cancel')).toBe(true);
    expect(screen.getByTestId('settings-delete-account')).toBeOnTheScreen();
  });
});
