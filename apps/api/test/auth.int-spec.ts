import request from 'supertest';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Faz 1a uçtan uca: gerçek PostgreSQL (TR ve BG ayrı veritabanı) ve Redis ile.
 * Kabul kriterleri: kayıt → doğrulama → giriş → profil; kaba kuvvet rate limit ile engellenir.
 */
const TR = 'tr.localhost';
const BG = 'bg.localhost';
const PASSWORD = 'Guvenli-Parola-2026';

let h: Harness;
const http = () => request(h.app.getHttpServer());

beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
});

async function register(host: string, email: string, extra: Record<string, unknown> = {}) {
  await http()
    .post('/v1/auth/register')
    .set('Host', host)
    .send({ email, password: PASSWORD, displayName: 'Test Kullanıcı', acceptTerms: true, ...extra })
    .expect(202, { status: 'accepted' });
}

async function verify(email: string) {
  await http()
    .post('/v1/auth/verify-email')
    .send({ token: h.mail.lastToken(email) })
    .expect(204);
}

async function login(host: string, email: string, password = PASSWORD) {
  return http()
    .post('/v1/auth/login')
    .set('Host', host)
    .send({ email, password, deviceName: 'test' });
}

async function signedUp(host: string, email: string) {
  await register(host, email);
  await verify(email);
  const res = await login(host, email);
  expect(res.status).toBe(200);
  return res.body as { accessToken: string; refreshToken: string; user: { id: string } };
}

describe('kayıt ve e-posta doğrulama', () => {
  it('kayıt → doğrulama → giriş → profil (TR)', async () => {
    await register(TR, 'Ayse@Example.com');
    const user = await h.databases.db('TR').user.findFirstOrThrow({ include: { profile: true } });
    expect(await h.databases.db('BG').user.count()).toBe(0);
    // Kişisel veri düz metin saklanmaz; parola argon2id.
    expect(user.emailEnc).not.toContain('ayse');
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
    expect(user.emailVerifiedAt).toBeNull();

    // Doğrulamadan giriş yapılamaz.
    const early = await login(TR, 'ayse@example.com');
    expect(early.status).toBe(403);
    expect(early.body.code).toBe('auth.errors.emailNotVerified');

    await verify('ayse@example.com');
    // Bağlantı tek kullanımlık.
    await http()
      .post('/v1/auth/verify-email')
      .send({ token: h.mail.lastToken('ayse@example.com') })
      .expect(400);

    const res = await login(TR, 'AYSE@example.com');
    expect(res.status).toBe(200);
    expect(res.body.user).toEqual({ id: `tr_${user.id}`, market: 'TR', locale: 'tr' });

    const me = await http()
      .get('/v1/me')
      .set('Authorization', `Bearer ${res.body.accessToken}`)
      .expect(200);
    expect(me.body).toMatchObject({
      id: `tr_${user.id}`,
      email: 'ayse@example.com',
      emailVerified: true,
      displayName: 'Test Kullanıcı',
      market: 'TR',
    });

    const actions = await h.databases.db('TR').auditLog.findMany({ orderBy: { createdAt: 'asc' } });
    expect(actions.map((a) => a.action)).toEqual([
      'auth.register',
      'auth.email_verified',
      'auth.login',
    ]);
    expect(actions.every((a) => a.ipHash && !a.ipHash.includes('127.0.0.1'))).toBe(true);
  });

  it('BG kullanıcısı BG veritabanına yazılır; TR sitesinden de giriş yapabilir', async () => {
    await register(BG, 'ivan@example.bg', { locale: 'bg' });
    expect(await h.databases.db('BG').user.count()).toBe(1);
    expect(await h.databases.db('TR').user.count()).toBe(0);
    expect(h.mail.sent[0]?.text).toContain('http://bg.localhost:3000/bg/potvardi-imeyl#token=bg.');
    await verify('ivan@example.bg');

    const res = await login(TR, 'ivan@example.bg');
    expect(res.status).toBe(200);
    expect(res.body.user.market).toBe('BG');
    expect(res.body.refreshToken).toMatch(/^bg\./);
  });

  it('e-posta tüm marketlerde benzersiz; yanıt aynı, sahibine bilgi gider', async () => {
    await register(TR, 'ali@example.com');
    await register(BG, 'ali@example.com');
    expect(await h.databases.db('BG').user.count()).toBe(0);
    expect(await h.databases.db('TR').user.count()).toBe(1);
    expect(h.mail.sent.map((m) => m.subject)).toEqual([
      'E-posta adresinizi doğrulayın',
      'Argus hesabınız zaten var',
    ]);
  });

  it('doğrulama tekrarı yalnızca kayıtlı, doğrulanmamış hesaba gider', async () => {
    await register(TR, 'ali@example.com');
    const first = h.mail.lastToken('ali@example.com');
    for (const email of ['ali@example.com', 'yok@example.com']) {
      await http().post('/v1/auth/verify-email/resend').send({ email }).expect(202);
    }
    expect(h.mail.sent).toHaveLength(2);
    // Eski bağlantı geçersiz, yenisi geçerli.
    await http().post('/v1/auth/verify-email').send({ token: first }).expect(400);
    await verify('ali@example.com');
  });
});

describe('oturumlar ve yenileme tokenı', () => {
  it('yenileme tokenı döner; eski token tekrar kullanılırsa oturum kapanır', async () => {
    const { refreshToken, accessToken } = await signedUp(TR, 'ali@example.com');

    const rotated = await http().post('/v1/auth/refresh').send({ refreshToken }).expect(200);
    expect(rotated.body.refreshToken).not.toBe(refreshToken);

    // Çalınmış token senaryosu: eski token yeniden geldi.
    const reuse = await http().post('/v1/auth/refresh').send({ refreshToken }).expect(401);
    expect(reuse.body.code).toBe('auth.errors.invalidSession');
    // Oturumun yeni tokenı da artık geçersiz; erişim tokenı anında reddedilir.
    await http()
      .post('/v1/auth/refresh')
      .send({ refreshToken: rotated.body.refreshToken })
      .expect(401);
    await http().get('/v1/me').set('Authorization', `Bearer ${accessToken}`).expect(401);
    await http()
      .get('/v1/me')
      .set('Authorization', `Bearer ${rotated.body.accessToken}`)
      .expect(401);
  });

  it('oturum listesi, tek oturum kapatma ve tüm cihazlardan çıkış', async () => {
    const a = await signedUp(TR, 'ali@example.com');
    const b = (await login(TR, 'ali@example.com')).body as typeof a;
    const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

    const list = await http().get('/v1/auth/sessions').set(auth(a.accessToken)).expect(200);
    expect(list.body).toHaveLength(2);
    expect(list.body.filter((s: { current: boolean }) => s.current)).toHaveLength(1);

    const other = list.body.find((s: { current: boolean }) => !s.current) as { id: string };
    await http().delete(`/v1/auth/sessions/${other.id}`).set(auth(a.accessToken)).expect(204);
    await http().get('/v1/me').set(auth(b.accessToken)).expect(401);
    await http().delete(`/v1/auth/sessions/${other.id}`).set(auth(a.accessToken)).expect(404);

    await http().post('/v1/auth/logout-all').set(auth(a.accessToken)).expect(204);
    await http().get('/v1/me').set(auth(a.accessToken)).expect(401);
    await http().post('/v1/auth/refresh').send({ refreshToken: a.refreshToken }).expect(401);
  });

  it('çıkış yalnızca geçerli oturumu kapatır', async () => {
    const a = await signedUp(TR, 'ali@example.com');
    const b = (await login(TR, 'ali@example.com')).body as typeof a;
    await http()
      .post('/v1/auth/logout')
      .set('Authorization', `Bearer ${a.accessToken}`)
      .expect(204);
    await http().get('/v1/me').set('Authorization', `Bearer ${a.accessToken}`).expect(401);
    await http().get('/v1/me').set('Authorization', `Bearer ${b.accessToken}`).expect(200);
  });
});

describe('şifre sıfırlama', () => {
  it('bağlantıyla yeni parola; eski parola ve tüm oturumlar geçersiz', async () => {
    const session = await signedUp(BG, 'ivan@example.bg');
    await http()
      .post('/v1/auth/password/forgot')
      .set('Host', TR)
      .send({ email: 'ivan@example.bg' })
      .expect(202);
    await http().post('/v1/auth/password/forgot').send({ email: 'yok@example.bg' }).expect(202);
    const token = h.mail.lastToken('ivan@example.bg');
    expect(token).toMatch(/^bg\./);

    await http()
      .post('/v1/auth/password/reset')
      .send({ token, password: 'Yeni-Parola-2027' })
      .expect(204);
    await http()
      .post('/v1/auth/password/reset')
      .send({ token, password: 'Baska-Parola-2028' })
      .expect(400);

    expect((await login(BG, 'ivan@example.bg')).status).toBe(401);
    expect((await login(BG, 'ivan@example.bg', 'Yeni-Parola-2027')).status).toBe(200);
    await http().get('/v1/me').set('Authorization', `Bearer ${session.accessToken}`).expect(401);
    expect(h.mail.sent.at(-1)?.subject).toBe('Паролата ви е сменена');
  });
});

describe('kaba kuvvet koruması', () => {
  it('5 hatalı denemeden sonra doğru parola bile 429 alır (Retry-After)', async () => {
    await signedUp(TR, 'ali@example.com');
    for (let i = 0; i < 5; i += 1) {
      const res = await login(TR, 'ali@example.com', `yanlis-${i}`);
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('auth.errors.invalidCredentials');
    }
    const blocked = await login(TR, 'ali@example.com');
    expect(blocked.status).toBe(429);
    expect(blocked.body.code).toBe('auth.errors.locked');
    expect(blocked.body.message).toBe(
      'Çok fazla hatalı deneme yapıldı. 15 dakika sonra tekrar deneyin.',
    );
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(800);

    const audit = await h.databases
      .db('TR')
      .auditLog.findMany({ where: { action: 'auth.login_blocked' } });
    expect(audit).toHaveLength(1);
  });

  it('kayıtlı olmayan e-posta da aynı şekilde kilitlenir (hesap varlığı sızmaz)', async () => {
    for (let i = 0; i < 5; i += 1)
      expect((await login(TR, 'yok@example.com', 'x')).status).toBe(401);
    expect((await login(TR, 'yok@example.com', 'x')).status).toBe(429);
  });

  it('şifre sıfırlama hesap kilidini kaldırır', async () => {
    await signedUp(TR, 'ali@example.com');
    for (let i = 0; i < 5; i += 1) await login(TR, 'ali@example.com', 'yanlis');
    expect((await login(TR, 'ali@example.com')).status).toBe(429);
    await http().post('/v1/auth/password/forgot').send({ email: 'ali@example.com' }).expect(202);
    await http()
      .post('/v1/auth/password/reset')
      .send({ token: h.mail.lastToken('ali@example.com'), password: 'Yeni-Parola-2027' })
      .expect(204);
    expect((await login(TR, 'ali@example.com', 'Yeni-Parola-2027')).status).toBe(200);
  });
});

describe('kimlik uçlarında IP rate limit', () => {
  let strict: Harness;
  beforeAll(async () => {
    strict = await createHarness({ AUTH_THROTTLE_LIMIT: '3' });
  });
  afterAll(async () => {
    await strict.close();
  });

  it('sınır aşılınca 429 ve isteğin dilinde mesaj', async () => {
    await strict.reset();
    const send = () =>
      request(strict.app.getHttpServer())
        .post('/v1/auth/password/forgot')
        .set('Host', BG)
        .send({ email: 'a@example.com' });
    for (let i = 0; i < 3; i += 1) expect((await send()).status).toBe(202);
    const res = await send();
    expect(res.status).toBe(429);
    expect(res.body).toMatchObject({
      code: 'common.errors.tooManyRequests',
      message: 'Изпратени са твърде много заявки. Моля, опитайте отново след малко.',
    });
    // Genel uçlar bu sınırdan etkilenmez.
    await request(strict.app.getHttpServer()).get('/v1/hello').expect(200);
  });
});
