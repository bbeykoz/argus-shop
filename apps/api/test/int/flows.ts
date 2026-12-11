import { generate } from 'otplib';
import request from 'supertest';
import type { StaffRole } from '../../src/staff/staff.guard.js';
import type { Harness } from './harness.js';

export const PASSWORD = 'Guvenli-Parola-2026';

export interface Session {
  accessToken: string;
  refreshToken: string;
  user: { id: string };
}

/** Kayıt → e-posta doğrulama → giriş. */
export async function signedUp(h: Harness, host: string, email: string): Promise<Session> {
  const http = () => request(h.app.getHttpServer());
  await http()
    .post('/v1/auth/register')
    .set('Host', host)
    .send({ email, password: PASSWORD, displayName: 'Test Kullanıcı', acceptTerms: true })
    .expect(202);
  await http()
    .post('/v1/auth/verify-email')
    .send({ token: h.mail.lastToken(email) })
    .expect(204);
  const res = await http()
    .post('/v1/auth/login')
    .set('Host', host)
    .send({ email, password: PASSWORD })
    .expect(200);
  return res.body as Session;
}

/** Kayıt → giriş → SMS ile telefon doğrulama (KYC 1). */
export async function withPhone(
  h: Harness,
  host: string,
  email: string,
  phone: string,
): Promise<Session> {
  const session = await signedUp(h, host, email);
  const auth = { Authorization: `Bearer ${session.accessToken}` };
  await request(h.app.getHttpServer())
    .post('/v1/me/phone')
    .set('Host', host)
    .set(auth)
    .send({ phone })
    .expect(202);
  await request(h.app.getHttpServer())
    .post('/v1/me/phone/verify')
    .set('Host', host)
    .set(auth)
    .send({ code: h.mail.lastSmsCode(phone) })
    .expect(204);
  return session;
}

/** TOTP'yi açar (personel rolü 2FA'lı hesaba verilir); kurtarma kodlarını döner. */
export async function enableTotp(h: Harness, accessToken: string): Promise<string[]> {
  const http = () => request(h.app.getHttpServer());
  const auth = { Authorization: `Bearer ${accessToken}` };
  const setup = await http().post('/v1/me/2fa/totp/setup').set(auth).expect(200);
  const enabled = await http()
    .post('/v1/me/2fa/totp/enable')
    .set(auth)
    .send({ code: await generate({ secret: setup.body.secret }) })
    .expect(200);
  return enabled.body.recoveryCodes as string[];
}

/**
 * Personel oturumu: kayıt (TR), TOTP, rol ve ikinci adımlı giriş. Yönetim uçları 2FA ister.
 */
export async function staffSession(
  h: Harness,
  email: string,
  roles: readonly StaffRole[],
  markets: readonly ('TR' | 'BG')[],
): Promise<string> {
  const http = () => request(h.app.getHttpServer());
  const plain = await signedUp(h, 'tr.localhost', email);
  const recoveryCodes = await enableTotp(h, plain.accessToken);
  await h.databases.db('TR').user.update({
    where: { id: plain.user.id.replace(/^[a-z]{2}_/, '') },
    data: { staffRoles: [...roles], staffMarkets: [...markets] },
  });
  const first = await http()
    .post('/v1/auth/login')
    .set('Host', 'tr.localhost')
    .send({ email, password: PASSWORD })
    .expect(200);
  const second = await http()
    .post('/v1/auth/login/mfa')
    .send({ mfaToken: first.body.mfaToken, code: recoveryCodes[0] })
    .expect(200);
  return second.body.accessToken as string;
}
