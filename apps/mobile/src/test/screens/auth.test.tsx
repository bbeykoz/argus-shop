import { screen, userEvent, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import ForgotPassword from '../../app/forgot-password';
import Login from '../../app/login';
import Mfa from '../../app/mfa';
import Register from '../../app/register';
import VerifyEmail from '../../app/verify-email';
import { fakeFetch, memoryTokens } from '../fakes';
import { renderApp } from '../render';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
}));

beforeEach(() => jest.clearAllMocks());

describe('Giriş ekranı', () => {
  it('hatalı girişte API mesajını gösterir', async () => {
    const user = userEvent.setup();
    const { fetch } = fakeFetch({
      'POST /v1/auth/login': () => ({
        status: 401,
        body: { code: 'auth.errors.invalidCredentials', message: 'E-posta veya şifre hatalı.' },
      }),
    });
    await renderApp(<Login />, { tokens: memoryTokens(), fetch });

    await user.type(screen.getByLabelText('E-posta'), 'ayse@example.com');
    await user.type(screen.getByLabelText('Şifre'), 'yanlis-parola');
    await user.press(screen.getByRole('button', { name: 'Giriş yap' }));

    expect(await screen.findByText('E-posta veya şifre hatalı.')).toBeOnTheScreen();
  });

  it('2FA isteyen girişte kod ekranına geçer', async () => {
    const user = userEvent.setup();
    const { fetch } = fakeFetch({
      'POST /v1/auth/login': () => ({
        status: 200,
        body: { mfaRequired: true, mfaToken: 'mfa-token-123', methods: ['totp'], expiresIn: 300 },
      }),
    });
    await renderApp(<Login />, { tokens: memoryTokens(), fetch });

    await user.type(screen.getByLabelText('E-posta'), 'ayse@example.com');
    await user.type(screen.getByLabelText('Şifre'), 'parola-12345');
    await user.press(screen.getByRole('button', { name: 'Giriş yap' }));

    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/mfa'));
  });

  it('alan hatasını alanın altında gösterir', async () => {
    const user = userEvent.setup();
    const { fetch } = fakeFetch({
      'POST /v1/auth/login': () => ({
        status: 400,
        body: {
          code: 'common.errors.validation',
          message: 'Geçersiz',
          fields: [{ field: 'email', code: 'invalid_format' }],
        },
      }),
    });
    await renderApp(<Login />, { tokens: memoryTokens(), fetch });

    await user.type(screen.getByLabelText('E-posta'), 'ayse');
    await user.type(screen.getByLabelText('Şifre'), 'x');
    await user.press(screen.getByRole('button', { name: 'Giriş yap' }));

    expect(await screen.findByText('Biçim geçersiz.')).toBeOnTheScreen();
    expect(screen.queryByText('Geçersiz')).not.toBeOnTheScreen();
  });
});

describe('2FA ekranı', () => {
  it('bekleyen 2FA yoksa geri döner', async () => {
    const { fetch } = fakeFetch({});
    await renderApp(<Mfa />, { tokens: memoryTokens(), fetch });
    await waitFor(() => expect(router.back).toHaveBeenCalled());
  });
});

describe('Kayıt ekranı', () => {
  async function fill(user: ReturnType<typeof userEvent.setup>) {
    await user.type(screen.getByLabelText('Görünen ad'), 'Ayşe');
    await user.type(screen.getByLabelText('E-posta'), 'ayse@example.com');
    await user.type(screen.getByLabelText('Şifre'), 'parola-12345');
  }

  it('sözleşme onayı olmadan göndermez', async () => {
    const user = userEvent.setup();
    const { fetch, calls } = fakeFetch({});
    await renderApp(<Register />, { tokens: memoryTokens(), fetch });

    await fill(user);
    await user.press(screen.getByRole('button', { name: 'Üye ol' }));

    expect(
      await screen.findByText('Devam etmek için sözleşmeyi kabul etmelisin.'),
    ).toBeOnTheScreen();
    expect(calls).toHaveLength(0);
  });

  it('başarılı kayıttan sonra e-posta doğrulama ekranına geçer', async () => {
    const user = userEvent.setup();
    const { fetch, calls } = fakeFetch({ 'POST /v1/auth/register': () => ({ status: 202 }) });
    await renderApp(<Register />, { tokens: memoryTokens(), fetch });

    await fill(user);
    await user.press(screen.getByRole('checkbox', { name: /Kullanıcı Sözleşmesini/ }));
    await user.press(screen.getByRole('checkbox', { name: /Kampanya/ }));
    await user.press(screen.getByRole('button', { name: 'Üye ol' }));

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith({
        pathname: '/verify-email',
        params: { email: 'ayse@example.com' },
      }),
    );
    expect(calls[0]?.body).toEqual({
      displayName: 'Ayşe',
      email: 'ayse@example.com',
      password: 'parola-12345',
      acceptTerms: true,
      marketingOptIn: true,
      locale: 'tr',
    });
  });

  it('yasal metni marketin sitesinde açar', async () => {
    const user = userEvent.setup();
    const { fetch } = fakeFetch({});
    await renderApp(<Register />, { tokens: memoryTokens(), fetch });

    await user.press(screen.getByTestId('register-read-TERMS'));

    expect(openBrowserAsync).toHaveBeenCalledWith('http://tr.localhost:3000/tr/yasal/terms');
  });
});

describe('E-posta doğrulama ekranı', () => {
  it('bağlantıyı tekrar gönderir', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ email: 'ayse@example.com' });
    const user = userEvent.setup();
    const { fetch, calls } = fakeFetch({
      'POST /v1/auth/verify-email/resend': () => ({ status: 202 }),
    });
    await renderApp(<VerifyEmail />, { tokens: memoryTokens(), fetch });

    expect(screen.getByText(/ayse@example.com adresine/)).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Bağlantıyı tekrar gönder' }));

    expect(await screen.findByText('Doğrulama bağlantısı tekrar gönderildi.')).toBeOnTheScreen();
    expect(calls[0]?.body).toEqual({ email: 'ayse@example.com' });
  });

  it('hata mesajını gösterir', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ email: 'ayse@example.com' });
    const user = userEvent.setup();
    const { fetch } = fakeFetch({
      'POST /v1/auth/verify-email/resend': () => ({
        status: 429,
        body: { code: 'common.errors.tooManyRequests', message: 'Çok fazla istek' },
      }),
    });
    await renderApp(<VerifyEmail />, { tokens: memoryTokens(), fetch });

    await user.press(screen.getByRole('button', { name: 'Bağlantıyı tekrar gönder' }));
    expect(await screen.findByText('Çok fazla istek')).toBeOnTheScreen();
  });
});

describe('Şifremi unuttum ekranı', () => {
  it('sıfırlama bağlantısı ister', async () => {
    const user = userEvent.setup();
    const { fetch, calls } = fakeFetch({
      'POST /v1/auth/password/forgot': () => ({ status: 202 }),
    });
    await renderApp(<ForgotPassword />, { tokens: memoryTokens(), fetch });

    await user.type(screen.getByLabelText('E-posta'), ' ayse@example.com ');
    await user.press(screen.getByRole('button', { name: 'Bağlantı gönder' }));

    expect(await screen.findByTestId('forgot-sent')).toBeOnTheScreen();
    expect(calls[0]?.body).toEqual({ email: 'ayse@example.com' });
  });
});
