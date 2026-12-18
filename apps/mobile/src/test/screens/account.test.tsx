import { fireEvent, screen, userEvent, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import * as LocalAuthentication from 'expo-local-authentication';
import type { ReactNode } from 'react';
import { Text } from 'react-native';
import AccountTab from '../../app/(tabs)/account';
import Phone from '../../app/phone';
import Welcome from '../../app/welcome';
import { AppLock } from '../../components/app-lock';
import { useSession } from '../../lib/session';
import { fakeFetch, memoryTokens, SESSION } from '../fakes';
import { ME, renderApp, testPreferences } from '../render';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
}));

beforeEach(() => jest.clearAllMocks());

describe('Hesabım', () => {
  it('oturum kapalıyken giriş ve kayıt düğmelerini, market seçimini gösterir', async () => {
    const user = userEvent.setup();
    const prefs = testPreferences();
    const { fetch } = fakeFetch({});
    await renderApp(<AccountTab />, { tokens: memoryTokens(), fetch, prefs });

    await user.press(await screen.findByTestId('account-login'));
    expect(router.push).toHaveBeenCalledWith('/login');

    await user.press(screen.getByRole('radio', { name: 'Bulgaristan' }));
    expect(prefs.chooseMarket).toHaveBeenCalledWith('BG');
    expect(screen.queryByTestId('settings-biometric')).not.toBeOnTheScreen();
  });

  it('oturum açıkken hesap bilgisini, telefon doğrulamayı ve çıkışı gösterir', async () => {
    const user = userEvent.setup();
    const tokens = memoryTokens(SESSION);
    const { fetch, calls } = fakeFetch({
      'GET /v1/me': () => ({ status: 200, body: ME }),
      'POST /v1/auth/logout': () => ({ status: 204 }),
    });
    await renderApp(<AccountTab />, { tokens, fetch });

    expect(await screen.findByTestId('account-email')).toHaveTextContent('ayse@example.com');
    expect(screen.getByTestId('account-phone')).toHaveTextContent('Eklenmedi');
    expect(screen.getByTestId('settings-market')).toHaveTextContent('Türkiye');

    await user.press(screen.getByTestId('account-verify-phone'));
    expect(router.push).toHaveBeenCalledWith('/phone');

    await user.press(screen.getByTestId('settings-logout'));
    await waitFor(() => expect(tokens.current()).toBeNull());
    expect(calls.some((c) => c.url === '/v1/auth/logout')).toBe(true);
    expect(await screen.findByTestId('account-login')).toBeOnTheScreen();
  });

  it('dil seçimini hesaba yazar', async () => {
    const user = userEvent.setup();
    const prefs = testPreferences();
    const { fetch, calls } = fakeFetch({
      'GET /v1/me': () => ({ status: 200, body: ME }),
      'PATCH /v1/me/profile': () => ({ status: 200, body: {} }),
    });
    await renderApp(<AccountTab />, { tokens: memoryTokens(SESSION), fetch, prefs });

    await user.press(await screen.findByTestId('settings-language-en'));

    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    expect(prefs.chooseLocale).toHaveBeenCalledWith('en');
  });

  it('yeniden onay bekleyen sözleşmeyi kabul ettirir', async () => {
    const user = userEvent.setup();
    let accepted = false;
    const { fetch, calls } = fakeFetch({
      'GET /v1/me': () => ({
        status: 200,
        body: { ...ME, pendingConsents: accepted ? [] : ['TERMS'] },
      }),
      'POST /v1/me/legal/accept': () => {
        accepted = true;
        return { status: 204 };
      },
    });
    await renderApp(<AccountTab />, { tokens: memoryTokens(SESSION), fetch });

    await user.press(await screen.findByTestId('account-reconsent-accept'));

    await waitFor(() => expect(screen.queryByTestId('account-reconsent')).not.toBeOnTheScreen());
    expect(calls.find((c) => c.url === '/v1/me/legal/accept')?.body).toEqual({ types: ['TERMS'] });
  });

  it('biyometrik kilidi doğrulamadan sonra açar', async () => {
    const prefs = testPreferences();
    const { fetch } = fakeFetch({ 'GET /v1/me': () => ({ status: 200, body: ME }) });
    await renderApp(<AccountTab />, { tokens: memoryTokens(SESSION), fetch, prefs });

    await fireEvent(await screen.findByRole('switch'), 'valueChange', true);

    await waitFor(() => expect(prefs.setBiometric).toHaveBeenCalledWith(true));
    expect(LocalAuthentication.authenticateAsync).toHaveBeenCalled();
  });

  it('cihazda biyometrik yoksa uyarır', async () => {
    jest.mocked(LocalAuthentication.isEnrolledAsync).mockResolvedValueOnce(false);
    const prefs = testPreferences();
    const { fetch } = fakeFetch({ 'GET /v1/me': () => ({ status: 200, body: ME }) });
    await renderApp(<AccountTab />, { tokens: memoryTokens(SESSION), fetch, prefs });

    await fireEvent(await screen.findByRole('switch'), 'valueChange', true);

    expect(
      await screen.findByText('Bu cihazda biyometrik doğrulama ayarlı değil.'),
    ).toBeOnTheScreen();
    expect(prefs.setBiometric).not.toHaveBeenCalled();
  });

  it('kullanıcı bilgisi yüklenemezse tekrar denetir', async () => {
    let fail = true;
    const user = userEvent.setup();
    const { fetch } = fakeFetch({
      'GET /v1/me': () => (fail ? { status: 500 } : { status: 200, body: ME }),
    });
    await renderApp(<AccountTab />, { tokens: memoryTokens(SESSION), fetch });

    fail = false;
    await user.press(await screen.findByRole('button', { name: 'Tekrar dene' }));
    expect(await screen.findByTestId('account-email')).toBeOnTheScreen();
  });
});

describe('Telefon doğrulama', () => {
  it('kodu gönderir, doğrular ve geri döner', async () => {
    const user = userEvent.setup();
    const { fetch, calls } = fakeFetch({
      'GET /v1/me': () => ({ status: 200, body: ME }),
      'POST /v1/me/phone': () => ({ status: 202, body: { status: 'accepted' } }),
      'POST /v1/me/phone/verify': () => ({ status: 204 }),
    });
    await renderApp(<Phone />, { tokens: memoryTokens(SESSION), fetch });

    const number = await screen.findByLabelText('Cep telefonu');
    expect(number).toHaveDisplayValue('+90 ');
    await user.type(number, '532 000 00 00');
    await user.press(screen.getByRole('button', { name: 'Kod gönder' }));

    expect(await screen.findByTestId('phone-sent')).toHaveTextContent(/\+90 532 000 00 00/);
    await user.type(screen.getByLabelText('SMS kodu'), '12a3456');
    await user.press(screen.getByRole('button', { name: 'Doğrula' }));

    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(calls.find((c) => c.url === '/v1/me/phone')?.body).toEqual({
      phone: '+90 532 000 00 00',
    });
    expect(calls.find((c) => c.url === '/v1/me/phone/verify')?.body).toEqual({ code: '123456' });
  });

  it('hatalı kodda mesaj gösterir', async () => {
    const user = userEvent.setup();
    const { fetch } = fakeFetch({
      'GET /v1/me': () => ({ status: 200, body: ME }),
      'POST /v1/me/phone': () => ({ status: 202 }),
      'POST /v1/me/phone/verify': () => ({
        status: 400,
        body: { code: 'auth.errors.otpInvalid', message: 'Kod hatalı.' },
      }),
    });
    await renderApp(<Phone />, { tokens: memoryTokens(SESSION), fetch });

    await user.press(await screen.findByRole('button', { name: 'Kod gönder' }));
    await user.type(await screen.findByLabelText('SMS kodu'), '000000');
    await user.press(screen.getByRole('button', { name: 'Doğrula' }));

    expect(await screen.findByText('Kod hatalı.')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Numarayı değiştir' }));
    expect(screen.getByLabelText('Cep telefonu')).toBeOnTheScreen();
  });
});

describe('Karşılama', () => {
  it('önerilen marketi seçili getirir, seçimi kaydeder', async () => {
    const user = userEvent.setup();
    const prefs = testPreferences({ market: null, suggestedMarket: 'BG' });
    const { fetch } = fakeFetch({});
    await renderApp(<Welcome />, { tokens: memoryTokens(), fetch, prefs });

    expect(screen.getByRole('radio', { name: /Bulgaristan/ })).toBeSelected();
    await user.press(screen.getByRole('radio', { name: /Türkiye/ }));
    await user.press(screen.getByRole('button', { name: 'Devam et' }));

    expect(prefs.chooseMarket).toHaveBeenCalledWith('TR');
  });
});

describe('Uygulama kilidi', () => {
  const content = <Text>içerik</Text>;

  it('saklı oturumla açılışta kilitler, doğrulanınca açar', async () => {
    const { fetch } = fakeFetch({ 'GET /v1/me': () => ({ status: 200, body: ME }) });
    let resolveAuth: (value: { success: boolean }) => void = () => undefined;
    jest
      .mocked(LocalAuthentication.authenticateAsync)
      .mockImplementationOnce(() => new Promise((resolve) => (resolveAuth = resolve as never)));
    await renderApp(<Gate>{content}</Gate>, {
      tokens: memoryTokens(SESSION),
      fetch,
      prefs: testPreferences({ biometric: true }),
    });

    expect(await screen.findByTestId('app-lock')).toBeOnTheScreen();
    resolveAuth({ success: true });
    await waitFor(() => expect(screen.queryByTestId('app-lock')).not.toBeOnTheScreen());
  });

  it('doğrulanamazsa şifreyle girişe döner (oturum kapanır)', async () => {
    jest.mocked(LocalAuthentication.authenticateAsync).mockResolvedValue({
      success: false,
      error: 'user_cancel',
    });
    const user = userEvent.setup();
    const tokens = memoryTokens(SESSION);
    const { fetch } = fakeFetch({
      'GET /v1/me': () => ({ status: 200, body: ME }),
      'POST /v1/auth/logout': () => ({ status: 204 }),
    });
    await renderApp(<Gate>{content}</Gate>, {
      tokens,
      fetch,
      prefs: testPreferences({ biometric: true }),
    });

    await user.press(await screen.findByTestId('lock-password'));

    await waitFor(() => expect(screen.queryByTestId('app-lock')).not.toBeOnTheScreen());
    expect(tokens.current()).toBeNull();
    jest.mocked(LocalAuthentication.authenticateAsync).mockResolvedValue({ success: true });
  });

  it('biyometrik kapalıysa kilitlemez', async () => {
    const { fetch } = fakeFetch({ 'GET /v1/me': () => ({ status: 200, body: ME }) });
    await renderApp(<Gate>{content}</Gate>, { tokens: memoryTokens(SESSION), fetch });
    expect(await screen.findByText('içerik')).toBeOnTheScreen();
    expect(screen.queryByTestId('app-lock')).not.toBeOnTheScreen();
  });
});

/** Kök düzendeki gibi: oturum yüklenene kadar kilidi kurma. */
function Gate({ children }: { readonly children: ReactNode }) {
  const session = useSession();
  if (session.status === 'loading') return null;
  return <AppLock>{children}</AppLock>;
}
