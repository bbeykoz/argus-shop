import { act, screen, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';
import { fakeFetch, memoryTokens, SESSION, tokenPair } from '../test/fakes';
import { ME, renderApp, testPreferences } from '../test/render';
import { useSession, type Session } from './session';

let session: Session;

function Probe() {
  session = useSession();
  return <Text testID="status">{`${session.status}:${session.me?.email ?? '-'}`}</Text>;
}

const login = (body: unknown) => () => ({ status: 200, body });

describe('SessionProvider', () => {
  it('saklı token yoksa oturum kapalı başlar', async () => {
    const { fetch } = fakeFetch({});
    await renderApp(<Probe />, { tokens: memoryTokens(), fetch });
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signedOut:-'));
  });

  it('saklı oturumu geri yükler ve kullanıcıyı çeker', async () => {
    const { fetch } = fakeFetch({ 'GET /v1/me': () => ({ status: 200, body: ME }) });
    await renderApp(<Probe />, { tokens: memoryTokens(SESSION), fetch });
    await waitFor(() =>
      expect(screen.getByTestId('status')).toHaveTextContent('signedIn:ayse@example.com'),
    );
    expect(session.restored).toBe(true);
  });

  it('saklı oturum geçersizse kapalıya düşer', async () => {
    const { fetch } = fakeFetch({
      'GET /v1/me': () => ({ status: 401 }),
      'POST /v1/auth/refresh': () => ({ status: 401 }),
    });
    await renderApp(<Probe />, { tokens: memoryTokens(SESSION), fetch });
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signedOut:-'));
  });

  it('girişte tokenları saklar, hesabın dilini uygular', async () => {
    const tokens = memoryTokens();
    const prefs = testPreferences({ locale: 'en' });
    const { fetch, calls } = fakeFetch({
      'POST /v1/auth/login': login({
        ...tokenPair(1),
        user: { id: 'u1', market: 'TR', locale: 'tr' },
      }),
      'GET /v1/me': () => ({ status: 200, body: ME }),
    });
    await renderApp(<Probe />, { tokens, fetch, prefs });
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent(/^signedOut/));

    await act(async () => {
      expect(await session.login('ayse@example.com', 'parola-12345')).toEqual({ kind: 'signedIn' });
    });

    expect(tokens.current()?.accessToken).toBe('access-1');
    expect(prefs.chooseLocale).toHaveBeenCalledWith('tr');
    expect(calls[0]?.body).toMatchObject({ email: 'ayse@example.com', password: 'parola-12345' });
    expect(screen.getByTestId('status')).toHaveTextContent('signedIn:ayse@example.com');
    expect(session.restored).toBe(false);
  });

  it('2FA isteyen girişi kodla tamamlar', async () => {
    const tokens = memoryTokens();
    const { fetch, calls } = fakeFetch({
      'POST /v1/auth/login': login({
        mfaRequired: true,
        mfaToken: 'mfa-token-123',
        methods: ['totp'],
        expiresIn: 300,
      }),
      'POST /v1/auth/login/mfa': login({
        ...tokenPair(3),
        user: { id: 'u1', market: 'TR', locale: 'tr' },
      }),
      'GET /v1/me': () => ({ status: 200, body: ME }),
    });
    await renderApp(<Probe />, { tokens, fetch });
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent(/^signedOut/));

    await act(async () => {
      expect(await session.login('ayse@example.com', 'parola-12345')).toEqual({ kind: 'mfa' });
    });
    expect(session.mfaPending).toBe(true);
    expect(tokens.current()).toBeNull();

    await act(async () => {
      expect(await session.completeMfa('123456')).toEqual({ kind: 'signedIn' });
    });
    expect(calls.find((c) => c.url === '/v1/auth/login/mfa')?.body).toEqual({
      mfaToken: 'mfa-token-123',
      code: '123456',
    });
    expect(session.mfaPending).toBe(false);
    expect(tokens.current()?.accessToken).toBe('access-3');
  });

  it('bekleyen 2FA yokken kod gönderilmez', async () => {
    const { fetch, calls } = fakeFetch({});
    await renderApp(<Probe />, { tokens: memoryTokens(), fetch });
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent(/^signedOut/));
    let outcome: unknown;
    await act(async () => {
      outcome = await session.completeMfa('123456');
    });
    expect(outcome).toMatchObject({ kind: 'error', error: { status: 401 } });
    expect(calls).toHaveLength(0);
  });

  it('giriş hatasını döner', async () => {
    const { fetch } = fakeFetch({
      'POST /v1/auth/login': () => ({
        status: 401,
        body: { code: 'auth.errors.invalidCredentials', message: 'Hatalı' },
      }),
    });
    await renderApp(<Probe />, { tokens: memoryTokens(), fetch });
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent(/^signedOut/));
    await act(async () => {
      expect(await session.login('a@b.co', 'x')).toMatchObject({
        kind: 'error',
        error: { code: 'auth.errors.invalidCredentials' },
      });
    });
  });

  it('kayıtta seçili dili gönderir', async () => {
    const { fetch, calls } = fakeFetch({ 'POST /v1/auth/register': () => ({ status: 202 }) });
    await renderApp(<Probe />, {
      tokens: memoryTokens(),
      fetch,
      prefs: testPreferences({ locale: 'en' }),
    });
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent(/^signedOut/));
    await act(async () => {
      expect(
        await session.register({
          displayName: 'Ayşe',
          email: 'ayse@example.com',
          password: 'parola-12345',
          acceptTerms: true,
          marketingOptIn: false,
        }),
      ).toBeNull();
    });
    expect(calls[0]?.body).toMatchObject({ locale: 'en', acceptTerms: true });
  });

  it('çıkışta API oturumunu kapatır ve tokenları siler', async () => {
    const tokens = memoryTokens(SESSION);
    const { fetch, calls } = fakeFetch({
      'GET /v1/me': () => ({ status: 200, body: ME }),
      'POST /v1/auth/logout': () => ({ status: 204 }),
    });
    await renderApp(<Probe />, { tokens, fetch });
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent(/^signedIn/));

    await act(async () => {
      await session.logout();
    });

    expect(calls.some((c) => c.url === '/v1/auth/logout')).toBe(true);
    expect(tokens.current()).toBeNull();
    expect(screen.getByTestId('status')).toHaveTextContent('signedOut:-');
  });

  it('dil değişikliğini oturum açıksa hesaba da yazar', async () => {
    const prefs = testPreferences();
    const { fetch, calls } = fakeFetch({
      'GET /v1/me': () => ({ status: 200, body: ME }),
      'PATCH /v1/me/profile': () => ({ status: 200, body: {} }),
    });
    await renderApp(<Probe />, { tokens: memoryTokens(SESSION), fetch, prefs });
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent(/^signedIn/));

    await act(async () => {
      await session.changeLocale('en');
    });

    expect(prefs.chooseLocale).toHaveBeenCalledWith('en');
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ locale: 'en' });
  });
});
