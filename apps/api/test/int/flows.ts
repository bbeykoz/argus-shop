import request from 'supertest';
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
