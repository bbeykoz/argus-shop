import { describe, expect, it } from 'vitest';
import { clearedSessionCookies, cookieNames, mfaCookie, sessionCookies } from './session-cookies';

const pair = {
  accessToken: 'at',
  expiresIn: 900,
  refreshToken: 'rt',
  refreshTokenExpiresAt: '2027-01-01T00:00:10.000Z',
};
const now = new Date('2027-01-01T00:00:00Z').getTime();

describe('oturum çerezleri', () => {
  it('HTTPS’te __Host- öneki', () => {
    expect(cookieNames(true).access).toBe('__Host-argus_at');
    expect(cookieNames(false)).toEqual({
      access: 'argus_at',
      refresh: 'argus_rt',
      mfa: 'argus_mfa',
    });
  });

  it('token çiftinden httpOnly çerezler; MFA çerezi silinir', () => {
    const cookies = sessionCookies(pair, true, now);
    expect(cookies.map((c) => [c.name, c.value, c.options.maxAge])).toEqual([
      ['__Host-argus_at', 'at', 900],
      ['__Host-argus_rt', 'rt', 10],
      ['__Host-argus_mfa', '', 0],
    ]);
    expect(cookies[0]?.options).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
    });
  });

  it('süresi geçmiş yenileme tokenında ömür 0', () => {
    const cookies = sessionCookies(pair, false, now + 60_000);
    expect(cookies[1]?.options.maxAge).toBe(0);
  });

  it('çıkışta hepsi silinir; MFA çerezi kısa ömürlü', () => {
    expect(
      clearedSessionCookies(false).every((c) => c.value === '' && c.options.maxAge === 0),
    ).toBe(true);
    expect(mfaCookie('m', 300, false)).toMatchObject({ name: 'argus_mfa', value: 'm' });
  });
});
