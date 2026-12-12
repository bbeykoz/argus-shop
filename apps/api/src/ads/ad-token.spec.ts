import { signAdToken, verifyAdToken, type AdTokenPayload } from './ad-token.js';

const SECRET = 'test-only-ad-token-secret-0123456789abc';
const NOW = Date.UTC(2027, 0, 20, 12);
const payload: AdTokenPayload = {
  market: 'TR',
  campaignId: '0193a5b2-7c1e-7f00-8a00-000000000001',
  creativeId: '0193a5b2-7c1e-7f00-8a00-000000000002',
  slot: 'HOME_TOP',
  expires: NOW / 1000 + 60,
};

describe('reklam jetonu', () => {
  it('imzalı jeton geri çözülür', () => {
    const token = signAdToken(SECRET, payload);
    expect(verifyAdToken(SECRET, token, NOW)).toEqual(payload);
  });

  it('başka anahtar, değiştirilmiş gövde, süresi dolmuş veya biçimsiz jeton reddedilir', () => {
    const token = signAdToken(SECRET, payload);
    expect(verifyAdToken('another-secret-another-secret-xxxxxxxx', token, NOW)).toBeNull();
    const [body, signature] = token.split('.') as [string, string];
    const forged = Buffer.from(
      JSON.stringify(['TR', payload.campaignId, payload.creativeId, 'SITE_POPUP', payload.expires]),
    ).toString('base64url');
    expect(verifyAdToken(SECRET, `${forged}.${signature}`, NOW)).toBeNull();
    expect(verifyAdToken(SECRET, token, NOW + 61_000)).toBeNull();
    expect(verifyAdToken(SECRET, `${body}.x`, NOW)).toBeNull();
    expect(verifyAdToken(SECRET, 42, NOW)).toBeNull();
  });

  it('bilinmeyen yer veya market içeren imzalı gövde de reddedilir', () => {
    const bad = signAdToken(SECRET, { ...payload, slot: 'NOPE' as never });
    expect(verifyAdToken(SECRET, bad, NOW)).toBeNull();
    const market = signAdToken(SECRET, { ...payload, market: 'DE' as never });
    expect(verifyAdToken(SECRET, market, NOW)).toBeNull();
  });
});
