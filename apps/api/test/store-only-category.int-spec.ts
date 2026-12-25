import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { signedUp, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Giydirme d4 (ADR-0102): Kozmetik, Süpermarket ve iç giyim yalnızca etkin mağazanın ilan verdiği
 * kategorilerdir. Mağazası biten satıcının ilanı süresi dolana kadar kalır, yeniden açılmaz.
 */
const TR = 'tr.localhost';
const LIPSTICK = stableId('category:cosmetics.makeup.lips');
const BRAS = stableId('category:fashion.women.underwear.bras');
const TSHIRT = stableId('category:fashion.women.tops.tshirts');
const DAY = 86_400_000;

let h: Harness;
const db = () => h.databases.db('TR');
const http = () => request(h.app.getHttpServer());
const bearer = (session: Session) => ({ Authorization: `Bearer ${session.accessToken}` });
const uuid = (publicId: string) => publicId.replace(/^[a-z]{2}_/, '');

beforeAll(async () => {
  h = await createHarness();
  await h.app.get(CatalogSeeder).seed('TR');
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
});

async function seller(slug: string, storeEndsInDays: number | null): Promise<Session> {
  const session = await signedUp(h, TR, `${slug}@example.com`);
  const id = uuid(session.user.id);
  await db().user.update({ where: { id }, data: { kycLevel: 2 } });
  if (storeEndsInDays !== null) {
    await db().store.create({ data: { userId: id, slug, name: slug } });
    await db().storeSubscription.create({
      data: {
        userId: id,
        plan: 'gallery',
        startsAt: new Date(Date.now() - 40 * DAY),
        endsAt: new Date(Date.now() + storeEndsInDays * DAY),
        renewMonths: 1,
      },
    });
  }
  return session;
}

const create = (session: Session, categoryId: string) =>
  http()
    .post('/v1/me/listings')
    .set('Host', TR)
    .set(bearer(session))
    .send({ categoryId, title: 'Mat ruj', originalLocale: 'tr' });
const move = (session: Session, id: string, action: string) =>
  http().post(`/v1/me/listings/${id}/${action}`).set('Host', TR).set(bearer(session)).send({});

async function listing(owner: Session, status: 'ACTIVE' | 'PASSIVE' | 'EXPIRED') {
  const row = await db().listing.create({
    data: {
      id: randomUUID(),
      sellerId: uuid(owner.user.id),
      categoryId: LIPSTICK,
      status,
      title: 'Mat ruj',
      description: 'Açıklama metni en az birkaç kelime içerir.',
      originalLocale: 'tr',
      priceMinor: 10_000n,
      currency: 'TRY',
      delivery: ['SHIPPING'],
      safePayment: true,
      publishedAt: new Date(Date.now() - 5 * DAY),
      expiresAt: new Date(Date.now() + (status === 'EXPIRED' ? -1 : 2) * DAY),
    },
  });
  return row.id;
}

const REFUSED = 'listing.errors.categoryStoreOnly';

describe('yalnızca mağaza kategorileri', () => {
  it('mağazasız ve mağazası biten satıcı taslak açamaz; mağaza açar', async () => {
    for (const session of [await seller('bireysel', null), await seller('biten', -1)]) {
      for (const category of [LIPSTICK, BRAS]) {
        const res = await create(session, category).expect(409);
        expect(res.body.code).toBe(REFUSED);
      }
      await create(session, TSHIRT).expect(201);
    }
    await create(await seller('guzellik', 30), LIPSTICK).expect(201);
  });

  it('taslağın kategorisi sonradan da çevrilemez', async () => {
    const session = await seller('bireysel', null);
    const { body } = await create(session, TSHIRT).expect(201);
    const res = await http()
      .patch(`/v1/me/listings/${body.id}`)
      .set('Host', TR)
      .set(bearer(session))
      .send({ categoryId: LIPSTICK })
      .expect(409);
    expect(res.body.code).toBe(REFUSED);
  });

  it('mağazası biten satıcı kapalı ilanı açamaz ve yenileyemez; yayındakini kapatabilir', async () => {
    const lapsed = await seller('biten', -1);
    expect((await move(lapsed, await listing(lapsed, 'PASSIVE'), 'activate')).body.code).toBe(
      REFUSED,
    );
    expect((await move(lapsed, await listing(lapsed, 'EXPIRED'), 'renew')).body.code).toBe(REFUSED);
    await move(lapsed, await listing(lapsed, 'ACTIVE'), 'deactivate').expect(200);
    const store = await seller('guzellik', 30);
    await move(store, await listing(store, 'PASSIVE'), 'activate').expect(200);
  });
});
