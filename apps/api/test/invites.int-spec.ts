import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { MaintenanceService } from '../src/maintenance/maintenance.service.js';
import { PASSWORD, signedUp, withPhone } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Rakip 2 (ADR-0120): davetle gelen üyenin ilk siparişi tamamlanıp iade süresi geçince iki tarafa
 * kişiye özel kupon. Aynı cihazda ödül yoktur.
 */
const TR = 'tr.localhost';
const DAY = 86_400_000;

let h: Harness;
const db = () => h.databases.db('TR');
const http = () => request(h.app.getHttpServer());
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const uuid = (publicId: string) => publicId.replace(/^[a-z]{2}_/, '');
const sweep = () => h.app.get(MaintenanceService).sweep('TR');

beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
});

async function inviter() {
  const session = await signedUp(h, TR, 'eski@example.com');
  const { body } = await http().get('/v1/me/invites').set(bearer(session.accessToken)).expect(200);
  return { id: uuid(session.user.id), token: session.accessToken, code: body.code as string };
}

/** Davet koduyla kayıt; telefonu doğrulanmış sayılır. */
async function invited(code: string, email: string, phoneHash: string) {
  await http()
    .post('/v1/auth/register')
    .set('Host', TR)
    .send({
      email,
      password: PASSWORD,
      displayName: 'Yeni Üye',
      acceptTerms: true,
      inviteCode: code,
    })
    .expect(202);
  await http()
    .post('/v1/auth/verify-email')
    .send({ token: h.mail.lastToken(email) })
    .expect(204);
  const { body } = await http()
    .post('/v1/auth/login')
    .set('Host', TR)
    .send({ email, password: PASSWORD })
    .expect(200);
  const id = uuid(body.user.id as string);
  await db().user.update({ where: { id }, data: { phoneHash } });
  return { id, token: body.accessToken as string };
}

const order = (buyerId: string, sellerId: string, daysAgo: number, extra: object = {}) =>
  db().order.create({
    data: {
      listingId: randomUUID(),
      listingTitle: 'Bez ayakkabı',
      sellerId,
      buyerId,
      status: 'COMPLETED',
      fulfillment: 'SHIPPING',
      currency: 'TRY',
      itemMinor: 50_000n,
      buyerTotalMinor: 50_000n,
      sellerCommissionMinor: 2_500n,
      sellerNetMinor: 47_500n,
      paymentDeadline: new Date(),
      completedAt: new Date(Date.now() - daysAgo * DAY),
      ...extra,
    },
  });

describe('arkadaşını davet et', () => {
  it('ilk sipariş ve iade süresinden sonra iki tarafa kupon; tekrar taramada yeniden vermez', async () => {
    const old = await inviter();
    expect(old.code).toMatch(/^[0-9A-Z]{8}$/);
    const page = await http().get(`/v1/invites/${old.code.toLowerCase()}`).set('Host', TR);
    expect(page.body).toMatchObject({
      inviter: 'Test Kullanıcı',
      reward: { amountMinor: 5_000, currency: 'TRY' },
    });
    await http().get('/v1/invites/ZZZZZZZZ').set('Host', TR).expect(404);

    const friend = await invited(old.code, 'yeni@example.com', 'telefon-1');
    const seller = randomUUID();
    // Davet edenden alınan ürün, kapora, iade edilen ve süresi dolmayan sipariş sayılmaz.
    await order(friend.id, old.id, 40);
    await order(friend.id, seller, 40, { fulfillment: 'DEPOSIT' });
    await order(friend.id, seller, 40, { status: 'REFUNDED' });
    const recent = await order(friend.id, seller, 3);
    await expect(sweep()).resolves.toMatchObject({ invitesRewarded: 0, invitesRejected: 0 });

    await db().order.update({
      where: { id: recent.id },
      data: { completedAt: new Date(Date.now() - 15 * DAY) },
    });
    await expect(sweep()).resolves.toMatchObject({ invitesRewarded: 1, invitesRejected: 0 });
    await expect(sweep()).resolves.toMatchObject({ invitesRewarded: 0, invitesRejected: 0 });

    for (const token of [old.token, friend.token]) {
      const { body } = await http().get('/v1/coupons/mine').set(bearer(token)).expect(200);
      expect(body.items).toMatchObject([
        { personal: true, source: 'PLATFORM', amount: { amountMinor: 5_000 } },
      ]);
    }
    expect(await db().notification.count({ where: { type: 'inviteReward' } })).toBe(2);
    const { body } = await http().get('/v1/me/invites').set(bearer(old.token)).expect(200);
    expect(body).toMatchObject({ joined: 1, waiting: 0, rewards: 1 });

    // Aynı telefon başka hesapla ikinci kez ödül getirmez.
    await db().user.update({ where: { id: friend.id }, data: { phoneHash: null } });
    const again = await invited(old.code, 'yine@example.com', 'telefon-1');
    await order(again.id, seller, 20);
    await expect(sweep()).resolves.toMatchObject({ invitesRewarded: 0, invitesRejected: 1 });
    expect(await db().invite.findUnique({ where: { inviteeId: again.id } })).toMatchObject({
      status: 'REJECTED',
      reason: 'SAME_PHONE',
    });
  });

  it('aynı cihazdan açılan iki hesap ödül almaz; bozuk kod kaydı engellemez', async () => {
    const old = await inviter();
    const friend = await invited(old.code, 'ayni@example.com', 'telefon-2');
    await db().session.updateMany({ data: { deviceHash: 'ortak-cihaz' } });
    await order(friend.id, randomUUID(), 30);
    await expect(sweep()).resolves.toMatchObject({ invitesRewarded: 0, invitesRejected: 1 });
    expect(await db().coupon.count()).toBe(0);

    await invited('bozuk-kod', 'kodsuz@example.com', 'telefon-3');
    expect(await db().invite.count()).toBe(1);
  });

  it('telefonu doğrulanmış üyenin kodu değişmez', async () => {
    const session = await withPhone(h, TR, 'kod@example.com', '+905321112233');
    const read = () => http().get('/v1/me/invites').set(bearer(session.accessToken)).expect(200);
    const [first, second] = [await read(), await read()];
    expect(first.body.code).toBe(second.body.code);
  });
});
