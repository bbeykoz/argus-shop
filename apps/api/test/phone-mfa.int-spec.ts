import { generate } from 'otplib';
import request from 'supertest';
import { PASSWORD, signedUp } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/** Faz 1b uçtan uca: SMS ile telefon doğrulama ve TOTP iki adımlı giriş (gerçek DB + Redis). */
const TR = 'tr.localhost';
const BG = 'bg.localhost';

let h: Harness;
const http = () => request(h.app.getHttpServer());
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
});

describe('telefon doğrulama (SMS OTP)', () => {
  it('kayıt → giriş → SMS doğrulama → profilde doğrulanmış telefon, KYC 1', async () => {
    const { accessToken } = await signedUp(h, TR, 'ali@example.com');
    const sent = await http()
      .post('/v1/me/phone')
      .set(bearer(accessToken))
      .send({ phone: '0532 123 45 67' })
      .expect(202);
    expect(sent.body).toEqual({ status: 'accepted', expiresIn: 300, resendIn: 60 });

    const sms = h.mail.sent.at(-1)!;
    expect(sms.to).toBe('905321234567@sms.argus.localhost');
    expect(sms.text).toMatch(/^Argus doğrulama kodunuz: \d{6}\./);

    await http()
      .post('/v1/me/phone/verify')
      .set(bearer(accessToken))
      .send({ code: h.mail.lastSmsCode('+905321234567') })
      .expect(204);

    const me = await http().get('/v1/me').set(bearer(accessToken)).expect(200);
    expect(me.body).toMatchObject({ phone: '+905321234567', phoneVerified: true, kycLevel: 1 });
    const user = await h.databases.db('TR').user.findFirstOrThrow();
    expect(user.phoneEnc).not.toContain('5321234567');
  });

  it('BG numarası, Bulgarca SMS; bekleme süresi ve hatalı numara', async () => {
    const { accessToken } = await signedUp(h, BG, 'ivan@example.bg');
    await http()
      .post('/v1/me/phone')
      .set('Host', BG)
      .set(bearer(accessToken))
      .send({ phone: '+49 1512 3456789' })
      .expect(400)
      .expect((res) => expect(res.body.code).toBe('auth.errors.invalidPhone'));

    await http()
      .post('/v1/me/phone')
      .set('Host', BG)
      .set(bearer(accessToken))
      .send({ phone: '0888 123 456' })
      .expect(202);
    expect(h.mail.sent.at(-1)?.text).toMatch(/^Вашият код за потвърждение в Argus: \d{6}\./);

    const again = await http()
      .post('/v1/me/phone')
      .set('Host', BG)
      .set(bearer(accessToken))
      .send({ phone: '0888 123 456' })
      .expect(429);
    expect(again.body.code).toBe('auth.errors.codeCooldown');
    expect(Number(again.headers['retry-after'])).toBeGreaterThan(50);
  });

  it('başka hesaptaki numara, sahiplik kanıtlandıktan sonra reddedilir', async () => {
    const a = await signedUp(h, TR, 'ali@example.com');
    await http()
      .post('/v1/me/phone')
      .set(bearer(a.accessToken))
      .send({ phone: '+359888123456' })
      .expect(202);
    await http()
      .post('/v1/me/phone/verify')
      .set(bearer(a.accessToken))
      .send({ code: h.mail.lastSmsCode('+359888123456') })
      .expect(204);

    const b = await signedUp(h, BG, 'ivan@example.bg');
    // Kod gönderimi numaranın kayıtlı olduğunu ele vermez.
    await http()
      .post('/v1/me/phone')
      .set(bearer(b.accessToken))
      .send({ phone: '+359888123456' })
      .expect(202);
    const res = await http()
      .post('/v1/me/phone/verify')
      .set(bearer(b.accessToken))
      .send({ code: h.mail.lastSmsCode('+359888123456') })
      .expect(409);
    expect(res.body.code).toBe('auth.errors.phoneInUse');
  });

  it('5 yanlış koddan sonra doğru kod da geçmez', async () => {
    const { accessToken } = await signedUp(h, TR, 'ali@example.com');
    await http()
      .post('/v1/me/phone')
      .set(bearer(accessToken))
      .send({ phone: '05321234567' })
      .expect(202);
    const code = h.mail.lastSmsCode('+905321234567');
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i += 1) {
      await http()
        .post('/v1/me/phone/verify')
        .set(bearer(accessToken))
        .send({ code: wrong })
        .expect(400);
    }
    await http().post('/v1/me/phone/verify').set(bearer(accessToken)).send({ code }).expect(400);
  });
});

describe('TOTP iki adımlı doğrulama', () => {
  const now = () => Math.floor(Date.now() / 1000);

  async function enableTotp(accessToken: string) {
    const setup = await http().post('/v1/me/2fa/totp/setup').set(bearer(accessToken)).expect(200);
    expect(setup.body.otpauthUri).toMatch(/^otpauth:\/\/totp\/Argus:ali%40example\.com\?secret=/);
    const secret = setup.body.secret as string;
    await http()
      .post('/v1/me/2fa/totp/enable')
      .set(bearer(accessToken))
      .send({ code: '000000' })
      .expect(400);
    const enabled = await http()
      .post('/v1/me/2fa/totp/enable')
      .set(bearer(accessToken))
      .send({ code: await generate({ secret }) })
      .expect(200);
    expect(enabled.body.recoveryCodes).toHaveLength(10);
    return { secret, recoveryCodes: enabled.body.recoveryCodes as string[] };
  }

  function login() {
    return http().post('/v1/auth/login').send({ email: 'ali@example.com', password: PASSWORD });
  }

  it('açılınca giriş ikinci adım ister; aynı kod iki kez kullanılamaz', async () => {
    const { accessToken } = await signedUp(h, TR, 'ali@example.com');
    const { secret } = await enableTotp(accessToken);
    expect((await http().get('/v1/me').set(bearer(accessToken))).body.twoFactorEnabled).toBe(true);

    const first = await login().expect(200);
    expect(first.body).toMatchObject({ mfaRequired: true, methods: ['totp', 'recovery'] });
    expect(first.body.accessToken).toBeUndefined();

    await http()
      .post('/v1/auth/login/mfa')
      .send({ mfaToken: first.body.mfaToken, code: '000000' })
      .expect(401)
      .expect((res) => expect(res.body.code).toBe('auth.errors.mfaInvalid'));

    // Kurulumda kullanılan adım tekrar kabul edilmez; bir sonraki adımın kodu geçer.
    const code = await generate({ secret, epoch: now() + 30 });
    const ok = await http()
      .post('/v1/auth/login/mfa')
      .send({ mfaToken: first.body.mfaToken, code })
      .expect(200);
    expect(ok.body.refreshToken).toMatch(/^tr\./);
    // Tamamlanan adımın tokenı tekrar kullanılamaz.
    await http()
      .post('/v1/auth/login/mfa')
      .send({ mfaToken: first.body.mfaToken, code })
      .expect(401);

    const second = await login().expect(200);
    await http()
      .post('/v1/auth/login/mfa')
      .send({ mfaToken: second.body.mfaToken, code })
      .expect(401);
  });

  it('yedek kod bir kez geçer', async () => {
    const { accessToken } = await signedUp(h, TR, 'ali@example.com');
    const { recoveryCodes } = await enableTotp(accessToken);
    const code = recoveryCodes[0]!.toUpperCase();

    const a = await login().expect(200);
    await http().post('/v1/auth/login/mfa').send({ mfaToken: a.body.mfaToken, code }).expect(200);
    const b = await login().expect(200);
    await http().post('/v1/auth/login/mfa').send({ mfaToken: b.body.mfaToken, code }).expect(401);

    const used = await h.databases
      .db('TR')
      .auditLog.count({ where: { action: 'auth.recovery_code_used' } });
    expect(used).toBe(1);
  });

  it('5 hatalı ikinci adım denemesinden sonra yeniden giriş gerekir', async () => {
    const { accessToken } = await signedUp(h, TR, 'ali@example.com');
    const { secret } = await enableTotp(accessToken);
    const { body } = await login().expect(200);
    for (let i = 0; i < 5; i += 1) {
      await http()
        .post('/v1/auth/login/mfa')
        .send({ mfaToken: body.mfaToken, code: '000000' })
        .expect(401);
    }
    const res = await http()
      .post('/v1/auth/login/mfa')
      .send({ mfaToken: body.mfaToken, code: await generate({ secret, epoch: now() + 30 }) })
      .expect(401);
    expect(res.body.code).toBe('auth.errors.mfaExpired');
  });

  it('kapatmak için parola ve kod gerekir', async () => {
    const { accessToken } = await signedUp(h, TR, 'ali@example.com');
    const { secret } = await enableTotp(accessToken);
    const code = await generate({ secret, epoch: now() + 30 });
    await http()
      .post('/v1/me/2fa/totp/disable')
      .set(bearer(accessToken))
      .send({ password: 'yanlis', code })
      .expect(400);
    await http()
      .post('/v1/me/2fa/totp/disable')
      .set(bearer(accessToken))
      .send({ password: PASSWORD, code })
      .expect(204);
    const res = await login().expect(200);
    expect(res.body.accessToken).toBeDefined();
    expect(await h.databases.db('TR').recoveryCode.count()).toBe(0);
  });
});
