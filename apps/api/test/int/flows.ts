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
