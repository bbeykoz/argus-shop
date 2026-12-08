import { beforeEach, describe, expect, it, vi } from 'vitest';
import { _resetRefreshCache, refreshTokens } from './refresh.js';

const pair = { accessToken: 'a', expiresIn: 900, refreshToken: 'r2', refreshTokenExpiresAt: 'x' };

function respond(status: number, body: unknown = {}) {
  return vi.fn(async () => new Response(JSON.stringify(body), { status }));
}

describe('refreshTokens', () => {
  beforeEach(() => _resetRefreshCache());

  it('başarılı yenilemede token çifti; başlıklar iletilir', async () => {
    const fetchImpl = respond(200, pair);
    const result = await refreshTokens('r1', {
      apiUrl: 'http://api',
      headers: { 'X-Argus-Market': 'BG' },
      fetchImpl,
    });
    expect(result).toEqual(pair);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://api/v1/auth/refresh');
    expect(init.headers).toMatchObject({ 'X-Argus-Market': 'BG' });
    expect(JSON.parse(init.body as string)).toEqual({ refreshToken: 'r1' });
  });

  it('eşzamanlı istekler tek çağrıyı paylaşır; süre dolunca yeniden çağrılır', async () => {
    const fetchImpl = respond(200, pair);
    let now = 0;
    const context = { apiUrl: 'http://api', headers: {}, fetchImpl, now: () => now };
    await Promise.all([refreshTokens('r1', context), refreshTokens('r1', context)]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    now = 20_000;
    await refreshTokens('r1', context);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('400/401 geçersiz, diğer hatalar ve ağ hatası ulaşılamıyor', async () => {
    const context = (fetchImpl: typeof fetch) => ({ apiUrl: 'http://api', headers: {}, fetchImpl });
    expect(await refreshTokens('a', context(respond(401)))).toBe('invalid');
    expect(await refreshTokens('b', context(respond(400)))).toBe('invalid');
    expect(await refreshTokens('c', context(respond(503)))).toBe('unavailable');
    const broken = vi.fn(async () => {
      throw new Error('ECONNREFUSED');
    });
    expect(await refreshTokens('d', context(broken))).toBe('unavailable');
  });
});
