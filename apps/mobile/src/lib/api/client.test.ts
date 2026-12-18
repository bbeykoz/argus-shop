import { fakeFetch, memoryTokens, SESSION, tokenPair } from '../../test/fakes';
import { createApiClient, type ApiClientDeps } from './client';

type Overrides = Partial<Omit<ApiClientDeps, 'tokens'>> & {
  readonly tokens?: ReturnType<typeof memoryTokens>;
};

function client(overrides: Overrides) {
  const tokens = overrides.tokens ?? memoryTokens(SESSION);
  const onSessionExpired = jest.fn();
  const api = createApiClient({
    baseUrl: 'https://api.test',
    context: () => ({ market: 'BG', locale: 'tr', deviceId: 'device-0123456789abcdef' }),
    unavailableMessage: () => 'Hizmet yok',
    onSessionExpired,
    ...overrides,
    tokens,
  });
  return { api, tokens, onSessionExpired };
}

describe('createApiClient', () => {
  it('bağlam başlıklarını ve erişim tokenını gönderir, JSON yanıtı çözer', async () => {
    const { fetch, calls } = fakeFetch({
      'GET /v1/me': () => ({ status: 200, body: { id: 'u1' } }),
    });
    const { api } = client({ fetchImpl: fetch });

    const result = await api.request<{ id: string }>('/v1/me');

    expect(result).toEqual({ ok: true, status: 200, data: { id: 'u1' } });
    expect(calls[0]?.headers).toMatchObject({
      'X-Argus-Market': 'BG',
      'X-Argus-Locale': 'tr',
      'X-Argus-Device': 'device-0123456789abcdef',
      Authorization: 'Bearer access-1',
    });
  });

  it('auth: false isteklerinde token göndermez; boş gövde null olur', async () => {
    const { fetch, calls } = fakeFetch({ 'POST /v1/auth/register': () => ({ status: 202 }) });
    const { api } = client({ fetchImpl: fetch });

    const result = await api.request('/v1/auth/register', {
      method: 'POST',
      auth: false,
      body: { email: 'a@b.co' },
    });

    expect(result).toEqual({ ok: true, status: 202, data: null });
    expect(calls[0]?.headers.Authorization).toBeUndefined();
    expect(calls[0]?.headers['Content-Type']).toBe('application/json');
    expect(calls[0]?.body).toEqual({ email: 'a@b.co' });
  });

  it('API hatasını kod, mesaj ve alan hatalarıyla döner', async () => {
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
    const { api } = client({ fetchImpl: fetch });

    const result = await api.request('/v1/auth/login', { method: 'POST', auth: false, body: {} });

    expect(result).toEqual({
      ok: false,
      error: {
        status: 400,
        code: 'common.errors.validation',
        message: 'Geçersiz',
        fields: [{ field: 'email', code: 'invalid_format' }],
      },
    });
  });

  it('ağ hatasında kullanıcının dilinde "hizmet yok" döner', async () => {
    const { fetch } = fakeFetch({ 'GET /v1/me': () => new Error('offline') });
    const { api } = client({ fetchImpl: fetch });

    const result = await api.request('/v1/me');

    expect(result).toEqual({
      ok: false,
      error: { status: 503, code: 'common.errors.unavailable', message: 'Hizmet yok' },
    });
  });

  it('JSON olmayan hata gövdesinde genel kod kullanılır', async () => {
    const { fetch } = fakeFetch({ 'GET /v1/me': () => ({ status: 502 }) });
    const { api } = client({ fetchImpl: fetch });

    const result = await api.request('/v1/me');

    expect(result).toMatchObject({
      ok: false,
      error: { status: 502, code: 'common.errors.unavailable' },
    });
  });

  it('401 alınca tokenı yeniler, saklar ve isteği yeni tokenla tekrarlar', async () => {
    const { fetch, calls } = fakeFetch({
      'GET /v1/me': (call) =>
        call.headers.Authorization === 'Bearer access-2'
          ? { status: 200, body: { id: 'u1' } }
          : { status: 401, body: { code: 'auth.errors.invalidSession', message: 'x' } },
      'POST /v1/auth/refresh': () => ({ status: 200, body: tokenPair(2) }),
    });
    const { api, tokens } = client({ fetchImpl: fetch });

    const result = await api.request('/v1/me');

    expect(result.ok).toBe(true);
    expect(tokens.current()?.refreshToken).toBe('refresh-2');
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      'GET /v1/me',
      'POST /v1/auth/refresh',
      'GET /v1/me',
    ]);
    expect(calls[1]?.body).toEqual({ refreshToken: 'refresh-1' });
  });

  it('aynı anda 401 alan istekler tek yenilemeyi paylaşır', async () => {
    let refreshes = 0;
    const { fetch } = fakeFetch({
      'GET /v1/me': (call) =>
        call.headers.Authorization === 'Bearer access-2'
          ? { status: 200, body: {} }
          : { status: 401 },
      'GET /v1/me/kyc': (call) =>
        call.headers.Authorization === 'Bearer access-2'
          ? { status: 200, body: {} }
          : { status: 401 },
      'POST /v1/auth/refresh': async () => {
        refreshes += 1;
        await new Promise((resolve) => setTimeout(resolve, 5));
        return { status: 200, body: tokenPair(2) };
      },
    });
    const { api } = client({ fetchImpl: fetch });

    const results = await Promise.all([api.request('/v1/me'), api.request('/v1/me/kyc')]);

    expect(results.every((r) => r.ok)).toBe(true);
    expect(refreshes).toBe(1);
  });

  it('başka istek tokenı yenilemişse yeniden yenilemeden yeni tokenla dener', async () => {
    const tokens = memoryTokens(SESSION);
    const { fetch, calls } = fakeFetch({
      'GET /v1/me': async (call) => {
        if (call.headers.Authorization === 'Bearer access-2') return { status: 200, body: {} };
        // İstek yoldayken başka bir istek tokenı yeniledi.
        await tokens.set({ ...SESSION, accessToken: 'access-2', refreshToken: 'refresh-2' });
        return { status: 401 };
      },
    });
    const { api } = client({ fetchImpl: fetch, tokens });

    const result = await api.request('/v1/me');

    expect(result.ok).toBe(true);
    expect(calls.some((c) => c.url === '/v1/auth/refresh')).toBe(false);
  });

  it('yenileme tokenı geçersizse oturumu siler ve haber verir', async () => {
    const { fetch } = fakeFetch({
      'GET /v1/me': () => ({
        status: 401,
        body: { code: 'auth.errors.invalidSession', message: 'x' },
      }),
      'POST /v1/auth/refresh': () => ({ status: 401 }),
    });
    const { api, tokens, onSessionExpired } = client({ fetchImpl: fetch });

    const result = await api.request('/v1/me');

    expect(result).toMatchObject({ ok: false, error: { status: 401 } });
    expect(tokens.current()).toBeNull();
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
    expect(await api.hasSession()).toBe(false);
  });

  it('yenileme sırasında API yoksa oturumu korur ve "hizmet yok" döner', async () => {
    const { fetch } = fakeFetch({
      'GET /v1/me': () => ({ status: 401 }),
      'POST /v1/auth/refresh': () => ({ status: 503 }),
    });
    const { api, tokens, onSessionExpired } = client({ fetchImpl: fetch });

    const result = await api.request('/v1/me');

    expect(result).toMatchObject({ ok: false, error: { status: 503, message: 'Hizmet yok' } });
    expect(tokens.current()).toEqual(SESSION);
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  it('yenileme isteği ağ hatası verirse oturumu korur', async () => {
    const { fetch } = fakeFetch({
      'GET /v1/me': () => ({ status: 401 }),
      'POST /v1/auth/refresh': () => new Error('offline'),
    });
    const { api, tokens } = client({ fetchImpl: fetch });

    expect((await api.request('/v1/me')).ok).toBe(false);
    expect(tokens.current()).toEqual(SESSION);
  });

  it('oturum yokken 401 yenileme denemeden döner', async () => {
    const { fetch, calls } = fakeFetch({ 'GET /v1/me': () => ({ status: 401 }) });
    const { api } = client({ fetchImpl: fetch, tokens: memoryTokens(null) });

    expect((await api.request('/v1/me')).ok).toBe(false);
    expect(calls).toHaveLength(1);
  });

  it('signIn ve signOut tokenları yazar ve siler', async () => {
    const { fetch } = fakeFetch({});
    const { api, tokens } = client({ fetchImpl: fetch, tokens: memoryTokens(null) });

    await api.signIn(tokenPair(5) as never);
    expect(tokens.current()).toEqual({
      accessToken: 'access-5',
      refreshToken: 'refresh-5',
      refreshTokenExpiresAt: '2099-01-01T00:00:00.000Z',
    });
    await api.signOut();
    expect(await api.hasSession()).toBe(false);
  });
});
