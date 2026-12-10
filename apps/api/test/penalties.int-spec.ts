import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { PlacesService, placeId } from '../src/places/places.service.js';
import { PASSWORD, signedUp, staffSession, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Faz 7e (ADR-0048): yaptırımın hesap durumuna ve ilan görünürlüğüne etkisi, askıdaki hesabın
 * sınırlı erişimi, kısıtlı hesabın yayın engeli, itiraz (başka görevli karar verir) ve giriş
 * yapmadan DSA bildirimi (e-posta onayı, kuyruk, içerik kaldırma, bildirene karar).
 */
const TR = 'tr.localhost';
const SHOES = stableId('category:fashion.shoes');
const KADIKOY = placeId('TR', '34-kadikoy');
const STATEMENT = 'Mesajlarda alıcılar IBAN ile platform dışı ödemeye yönlendirildi.';

let h: Harness;
const http = () => request(h.app.getHttpServer());
const bearer = (session: Session) => ({ Authorization: `Bearer ${session.accessToken}` });
const staff = (token: string) => ({ Authorization: `Bearer ${token}` });
const uuid = (publicId: string) => publicId.replace(/^[a-z]{2}_/, '');
const db = () => h.databases.db('TR');

beforeAll(async () => {
  h = await createHarness();
  await h.app.get(CatalogSeeder).seed('TR');
  await h.app.get(PlacesService).import('TR');
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
});

async function listing(seller: Session): Promise<string> {
  const row = await db().listing.create({
    data: {
      id: randomUUID(),
      sellerId: uuid(seller.user.id),
      categoryId: SHOES,
      status: 'ACTIVE',
      title: 'Az kullanılmış spor ayakkabı',
      description: 'Bir kez giyildi, kutusuyla birlikte gönderilir.',
      originalLocale: 'tr',
      priceMinor: 100_000n,
      currency: 'TRY',
      placeId: KADIKOY,
      publishedAt: new Date(),
    },
  });
  return row.id;
}

describe('yaptırım ve itiraz', () => {
  it('askıya alma: ilan gizlenir, sınırlı erişim; başka görevli itirazla kaldırır', async () => {
    const seller = await signedUp(h, TR, 'satici@example.com');
    const listingId = await listing(seller);
    const issuer = staff(await staffSession(h, 'mod1@example.com', ['MODERATOR'], ['TR']));
    const reviewer = staff(await staffSession(h, 'mod2@example.com', ['MODERATOR'], ['TR']));
    const userId = uuid(seller.user.id);
    await http().get(`/v1/listings/${listingId}`).set('Host', TR).expect(200);

    const before = await http()
      .get(`/v1/admin/tr/users/${userId}/penalties`)
      .set(issuer)
      .expect(200);
    expect(before.body).toMatchObject({ suggested: 'WARNING', items: [] });
    await http()
      .post(`/v1/admin/tr/users/${userId}/penalties`)
      .set(issuer)
      .send({ level: 'SUSPENSION', reason: 'OFF_PLATFORM', statement: STATEMENT, days: 3 })
      .expect(201);
    expect(await db().user.findUnique({ where: { id: userId } })).toMatchObject({
      status: 'SUSPENDED',
    });

    // İlan herkese kapalı; satıcı sınırlı girer.
    await http().get(`/v1/listings/${listingId}`).set('Host', TR).expect(404);
    const login = await http()
      .post('/v1/auth/login')
      .set('Host', TR)
      .send({ email: 'satici@example.com', password: PASSWORD })
      .expect(200);
    const auth = { Authorization: `Bearer ${login.body.accessToken as string}` };
    await http().get('/v1/me').set(auth).expect(200);
    await http().get('/v1/orders').set(auth).expect(200);
    const blocked = await http().get('/v1/me/favorites').set(auth).expect(403);
    expect(blocked.body.code).toBe('penalties.errors.suspended');

    // Gerekçe bildirimi (uygulama içi ve e-posta).
    const notification = await db().notification.findFirst({ where: { userId } });
    expect(notification).toMatchObject({ type: 'penaltyApplied', inApp: true });
    const deliveries = await db().notificationDelivery.findMany({
      where: { notificationId: notification!.id },
    });
    expect(deliveries.map((d) => d.channel)).toContain('EMAIL');

    const mine = await http().get('/v1/me/penalties').set(auth).expect(200);
    expect(mine.body).toMatchObject({ status: 'SUSPENDED' });
    expect(mine.body.items[0]).toMatchObject({
      level: 'SUSPENSION',
      reason: 'OFF_PLATFORM',
      statement: STATEMENT,
      canAppeal: true,
    });
    await http()
      .post(`/v1/me/penalties/${mine.body.items[0].id as string}/appeal`)
      .set(auth)
      .send({ statement: 'Paylaştığım numara kargo takip numarasıydı, IBAN değil.' })
      .expect(204);

    const queue = await http().get('/v1/admin/tr/penalty-appeals').set(reviewer).expect(200);
    expect(queue.body.items).toHaveLength(1);
    const appealId = queue.body.items[0].id as string;
    const decision = { outcome: 'REVOKED', note: 'Numara kargo takip numarası; ihlal yok.' };
    const same = await http()
      .post(`/v1/admin/tr/penalty-appeals/${appealId}/decide`)
      .set(issuer)
      .send(decision)
      .expect(403);
    expect(same.body.code).toBe('penalties.errors.sameReviewer');
    await http()
      .post(`/v1/admin/tr/penalty-appeals/${appealId}/decide`)
      .set(reviewer)
      .send(decision)
      .expect(204);

    expect(await db().user.findUnique({ where: { id: userId } })).toMatchObject({
      status: 'ACTIVE',
      restrictedUntil: null,
    });
    await http().get(`/v1/listings/${listingId}`).set('Host', TR).expect(200);
    await http().get('/v1/me/favorites').set(auth).expect(200);
    const actions = (await db().auditLog.findMany({ select: { action: true } })).map(
      (r) => r.action,
    );
    expect(actions).toEqual(
      expect.arrayContaining([
        'penalty.applied',
        'penalty.appealed',
        'penalty.appeal_decided',
        'account.standing_changed',
      ]),
    );
  });

  it('kısıtlı hesap yayın yapamaz ama diğer uçları kullanır; süre bitince kalkar', async () => {
    const seller = await signedUp(h, TR, 'satici@example.com');
    const listingId = await listing(seller);
    const moderator = staff(await staffSession(h, 'mod@example.com', ['MODERATOR'], ['TR']));
    const userId = uuid(seller.user.id);
    await http()
      .post(`/v1/admin/tr/users/${userId}/penalties`)
      .set(moderator)
      .send({ level: 'RESTRICTION', reason: 'SPAM', statement: STATEMENT, days: 2 })
      .expect(201);
    const denied = await http()
      .post(`/v1/me/listings/${listingId}/publish`)
      .set(bearer(seller))
      .expect(403);
    expect(denied.body.code).toBe('penalties.errors.restricted');
    await http().get('/v1/me/favorites').set(bearer(seller)).expect(200);
    await http().get(`/v1/listings/${listingId}`).set('Host', TR).expect(200);

    // Süre geçti: guard yaptırımı kaldırır, yayın engeli kalkar (geçiş kurala takılır).
    await db().penalty.updateMany({ data: { endsAt: new Date(Date.now() - 1000) } });
    await db().user.update({
      where: { id: userId },
      data: { restrictedUntil: new Date(Date.now() - 1000) },
    });
    const after = await http().post(`/v1/me/listings/${listingId}/publish`).set(bearer(seller));
    expect(after.body.code).not.toBe('penalties.errors.restricted');
    expect(await db().user.findUnique({ where: { id: userId } })).toMatchObject({
      status: 'ACTIVE',
    });
  });

  it('girdi doğrulaması ve yetki', async () => {
    const seller = await signedUp(h, TR, 'satici@example.com');
    const moderator = staff(await staffSession(h, 'mod@example.com', ['MODERATOR'], ['TR']));
    const userId = uuid(seller.user.id);
    await http()
      .post(`/v1/admin/tr/users/${userId}/penalties`)
      .set(moderator)
      .send({ level: 'BAN', reason: 'SPAM', statement: 'kısa' })
      .expect(400);
    await http()
      .post(`/v1/admin/tr/users/${userId}/penalties`)
      .set(bearer(seller))
      .send({ level: 'BAN', reason: 'SPAM', statement: STATEMENT })
      .expect(403);
  });
});

describe('DSA bildirimi (giriş yapmadan)', () => {
  it('e-posta onayıyla kuyruğa girer; içerik kaldırılır, bildirene karar gider', async () => {
    const seller = await signedUp(h, TR, 'satici@example.com');
    const listingId = await listing(seller);
    const moderator = staff(await staffSession(h, 'mod@example.com', ['MODERATOR'], ['TR']));
    const notice = {
      listingId,
      reason: 'ILLEGAL_PRODUCT',
      explanation: 'Ürün sahte marka etiketiyle satılıyor; fotoğraflarda taklit logo var.',
      name: 'Ayşe Yılmaz',
      email: 'bildiren@example.com',
      goodFaith: true,
    };
    await http()
      .post('/v1/dsa/notices')
      .set('Host', TR)
      .send({ ...notice, goodFaith: false })
      .expect(400);
    await http()
      .post('/v1/dsa/notices')
      .set('Host', TR)
      .send({ ...notice, name: undefined })
      .expect(400);
    await http().post('/v1/dsa/notices').set('Host', TR).send(notice).expect(202);
    expect(
      (await http().get('/v1/admin/tr/dsa-notices').set(moderator).expect(200)).body.items,
    ).toEqual([]);

    await http()
      .post('/v1/dsa/notices/confirm')
      .send({ token: h.mail.lastToken('bildiren@example.com') })
      .expect(204);
    const queue = await http().get('/v1/admin/tr/dsa-notices').set(moderator).expect(200);
    expect(queue.body.items).toHaveLength(1);
    const noticeId = queue.body.items[0].id as string;
    const detail = await http()
      .get(`/v1/admin/tr/dsa-notices/${noticeId}`)
      .set(moderator)
      .expect(200);
    expect(detail.body).toMatchObject({ reason: 'ILLEGAL_PRODUCT', reporterName: 'Ayşe Yılmaz' });
    expect(JSON.stringify(detail.body)).not.toContain('bildiren@example.com');

    await http()
      .post(`/v1/admin/tr/dsa-notices/${noticeId}/resolve`)
      .set(moderator)
      .send({ decision: 'CONTENT_REMOVED', note: 'Taklit ürün; ilan kaldırıldı.' })
      .expect(400);
    await http()
      .post(`/v1/admin/tr/dsa-notices/${noticeId}/resolve`)
      .set(moderator)
      .send({
        decision: 'CONTENT_REMOVED',
        note: 'Taklit marka ürünü; ilan yasak ürün kuralı gereği kaldırıldı.',
        rejectCode: 'PROHIBITED_ITEM',
      })
      .expect(204);
    expect(await db().listing.findUnique({ where: { id: listingId } })).toMatchObject({
      status: 'REJECTED',
      rejectCode: 'PROHIBITED_ITEM',
    });
    const decided = h.mail.sent.filter((m) => m.to === 'bildiren@example.com').at(-1)!;
    expect(decided.text).toContain('Taklit marka ürünü');
    await http().get(`/v1/listings/${listingId}`).set('Host', TR).expect(404);
  });
});
