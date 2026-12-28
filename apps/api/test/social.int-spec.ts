import request from 'supertest';
import { PASSWORD, signedUp } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/** Google / Apple ile giriş (rakip 3a, ADR-0121): gerçek veritabanı ve Redis ile uçtan uca. */
const TR = 'tr.localhost';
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

const post = (path: string, body: object) => http().post(path).set('Host', TR).send(body);

async function complete(email: string, provider = 'google') {
  const started = await post('/v1/auth/social/start', { provider, locale: 'tr' }).expect(200);
  const url = new URL(started.body.url as string);
  const consent = await post('/v1/dev/social/consent', {
    provider,
    email,
    name: 'Ece',
    nonce: url.searchParams.get('nonce'),
    codeChallenge: url.searchParams.get('challenge'),
  }).expect(200);
  return post('/v1/auth/social/complete', {
    state: started.body.state,
    code: consent.body.code,
  });
}

it('üye olur, sonra tek dokunuşla girer; bağlantıyı şifresizken kaldıramaz', async () => {
  const first = await complete('ece@example.com');
  expect(first.status).toBe(200);
  expect(first.body).toMatchObject({ step: 'signup', email: 'ece@example.com' });

  await post('/v1/auth/social/register', {
    ticket: first.body.ticket,
    displayName: 'Ece',
    acceptTerms: false,
  }).expect(400);
  const joined = await post('/v1/auth/social/register', {
    ticket: first.body.ticket,
    displayName: 'Ece',
    acceptTerms: true,
    marketingOptIn: true,
  }).expect(200);
  const bearer = { Authorization: `Bearer ${joined.body.accessToken as string}` };
  const me = await http().get('/v1/me').set(bearer).expect(200);
  expect(me.body).toMatchObject({
    email: 'ece@example.com',
    emailVerified: true,
    hasPassword: false,
  });
  expect(await h.databases.db('TR').consent.count()).toBe(3);

  const again = await complete('ece@example.com');
  expect(again.body.user).toEqual(joined.body.user);

  const linked = await http().get('/v1/me/social-accounts').set(bearer).expect(200);
  expect(linked.body.items).toHaveLength(1);
  const refused = await http().delete('/v1/me/social-accounts/google').set(bearer).expect(409);
  expect(refused.body.code).toBe('auth.errors.socialPasswordFirst');
  await http().delete('/v1/me/social-accounts/baska').set(bearer).expect(404);
});

it('aynı e-postalı üyeliğe ancak şifreyle bağlanır; iki sağlayıcı birlikte durur', async () => {
  const session = await signedUp(h, TR, 'ali@example.com');
  const pending = await complete('ali@example.com', 'apple');
  expect(pending.body).toMatchObject({ step: 'link', hasPassword: true });
  const wrong = await post('/v1/auth/social/link', {
    ticket: pending.body.ticket,
    password: 'yanlis-parola',
  });
  expect(wrong.status).toBe(401);
  expect(await h.databases.db('TR').socialAccount.count()).toBe(0);

  const linked = await post('/v1/auth/social/link', {
    ticket: pending.body.ticket,
    password: PASSWORD,
  }).expect(200);
  expect(linked.body.user).toEqual(session.user);
  expect((await complete('ali@example.com', 'apple')).body.accessToken).toBeTruthy();

  const bearer = { Authorization: `Bearer ${linked.body.accessToken as string}` };
  await http().delete('/v1/me/social-accounts/apple').set(bearer).expect(204);
  expect((await complete('ali@example.com', 'apple')).body.step).toBe('link');
});
