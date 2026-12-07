import { SignJWT } from 'jose';
import { testEnv } from '../test-env.js';
import { sha256, TokenService } from './token.service.js';

const userId = '0193a5b2-7c1e-7f00-8a00-0123456789ab';
const sessionId = '0193a5b2-7c1e-7f00-8a00-ba9876543210';
const env = testEnv();
const tokens = new TokenService(env);
const secret = new TextEncoder().encode(env.JWT_ACCESS_SECRET);

function forge(claims: Record<string, unknown>, sub = `tr_${userId}`) {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(sub)
    .setIssuer(env.JWT_ISSUER)
    .setAudience('argus')
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(secret);
}

describe('TokenService — erişim tokenı', () => {
  it('imzalar ve doğrular', async () => {
    const token = await tokens.signAccess({ userId, market: 'BG', sessionId });
    await expect(tokens.verifyAccess(token)).resolves.toEqual({
      userId,
      publicId: `bg_${userId}`,
      market: 'BG',
      sessionId,
    });
    expect(tokens.accessTtlSeconds).toBe(900);
  });

  it('başka anahtar, süresi dolmuş veya tutarsız tokenı reddeder', async () => {
    const other = new TokenService(testEnv({ JWT_ACCESS_SECRET: 'x'.repeat(40) }));
    const foreign = await other.signAccess({ userId, market: 'TR', sessionId });
    await expect(tokens.verifyAccess(foreign)).resolves.toBeUndefined();

    const expired = await new SignJWT({ mkt: 'TR', sid: sessionId })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(`tr_${userId}`)
      .setIssuer(env.JWT_ISSUER)
      .setAudience('argus')
      .setIssuedAt(Math.floor(Date.now() / 1000) - 3600)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
      .sign(secret);
    await expect(tokens.verifyAccess(expired)).resolves.toBeUndefined();

    // market alanı kimlikle uyuşmuyor / oturum kimliği hatalı / kimlik biçimi hatalı
    await expect(
      tokens.verifyAccess(await forge({ mkt: 'BG', sid: sessionId })),
    ).resolves.toBeUndefined();
    await expect(
      tokens.verifyAccess(await forge({ mkt: 'TR', sid: 'x' })),
    ).resolves.toBeUndefined();
    await expect(
      tokens.verifyAccess(await forge({ mkt: 'TR', sid: sessionId }, userId)),
    ).resolves.toBeUndefined();
    await expect(tokens.verifyAccess('a.b.c')).resolves.toBeUndefined();
  });

  it('"none" algoritmasını kabul etmez', async () => {
    const header = Buffer.from(JSON.stringify({ alg: 'none' })).toString('base64url');
    const body = Buffer.from(
      JSON.stringify({
        sub: `tr_${userId}`,
        mkt: 'TR',
        sid: sessionId,
        iss: env.JWT_ISSUER,
        aud: 'argus',
        exp: 9e9,
        iat: 1,
      }),
    ).toString('base64url');
    await expect(tokens.verifyAccess(`${header}.${body}.`)).resolves.toBeUndefined();
  });
});

describe('TokenService — opak tokenlar', () => {
  it('market önekli rastgele token ve özetini üretir, geri çözer', () => {
    const a = tokens.newOpaqueToken('BG');
    const b = tokens.newOpaqueToken('BG');
    expect(a.token).toMatch(/^bg\.[\w-]{43}$/);
    expect(a.token).not.toBe(b.token);
    expect(a.hash).toBe(sha256(a.token));
    expect(tokens.parseOpaqueToken(a.token)).toEqual({ market: 'BG', hash: a.hash });
  });

  it('hatalı biçimi reddeder', () => {
    for (const bad of [
      '',
      'bg.',
      'xx.' + 'a'.repeat(43),
      'bg' + 'a'.repeat(44),
      'bg.' + 'a'.repeat(42),
    ]) {
      expect(tokens.parseOpaqueToken(bad)).toBeUndefined();
    }
  });
});
