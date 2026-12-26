import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { PiiCrypto } from '../src/crypto/pii-crypto.service.js';
import { PlacesService, placeId } from '../src/places/places.service.js';
import { PASSWORD, signedUp, staffSession, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Faz 7e (ADR-0048): yaptırımın hesap durumuna ve ilan görünürlüğüne etkisi, askıdaki hesabın
 * sınırlı erişimi, kısıtlı hesabın yayın engeli, itiraz (başka görevli karar verir) ve giriş
 * yapmadan DSA bildirimi (e-posta onayı, kuyruk, içerik kaldırma, bildirene karar).
 */
const TR = 'tr.localhost';
const SHOES = stableId('category:fashion.shoes.women.sneakers');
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
        penalty: { level: 'RESTRICTION', reason: 'IP_INFRINGEMENT', statement: STATEMENT, days: 7 },
      })
      .expect(204);
    // Yaptırım bildirime bağlı (ADR-0065); satıcı kısıtlandı ve gerekçe bildirimi aldı.
    const sellerId = uuid(seller.user.id);
    expect(await db().penalty.findFirst({ where: { userId: sellerId } })).toMatchObject({
      level: 'RESTRICTION',
      listingId,
      dsaNoticeId: noticeId,
    });
    expect(await db().user.findUnique({ where: { id: sellerId } })).toMatchObject({
      status: 'RESTRICTED',
    });
    expect(
      await db().notification.count({ where: { userId: sellerId, type: 'penaltyApplied' } }),
    ).toBe(1);
    const resolved = await http()
      .get(`/v1/admin/tr/dsa-notices/${noticeId}`)
      .set(moderator)
      .expect(200);
    expect(resolved.body.penalty).toMatchObject({ level: 'RESTRICTION', revokedAt: null });
    expect(await db().listing.findUnique({ where: { id: listingId } })).toMatchObject({
      status: 'REJECTED',
      rejectCode: 'PROHIBITED_ITEM',
    });
    const decided = h.mail.sent.filter((m) => m.to === 'bildiren@example.com').at(-1)!;
    expect(decided.text).toContain('Taklit marka ürünü');
    await http().get(`/v1/listings/${listingId}`).set('Host', TR).expect(404);
  });
});

describe('şeffaflık raporu (ADR-0065)', () => {
  it('kayıtlardan sayılır; xlsx dışa aktarımı denetlenir; yalnızca moderatör', async () => {
    const seller = await signedUp(h, TR, 'satici@example.com');
    const listingId = await listing(seller);
    const moderator = staff(await staffSession(h, 'mod@example.com', ['MODERATOR'], ['TR']));
    const now = new Date();
    const notice = await db().dsaNotice.create({
      data: {
        listingId,
        reason: 'SCAM',
        explanation: 'İlan sahibi kapora isteyip ortadan kayboluyor; birkaç kişi mağdur.',
        reporterEmailHash: 'hash',
        reporterEmailEnc: h.app.get(PiiCrypto).encrypt('TR', 'bildiren@example.com'),
        locale: 'tr',
        goodFaith: true,
        status: 'OPEN',
        verifiedAt: new Date(now.getTime() - 3 * 3_600_000),
      },
    });
    await http()
      .post(`/v1/admin/tr/dsa-notices/${notice.id}/resolve`)
      .set(moderator)
      .send({
        decision: 'CONTENT_REMOVED',
        note: 'Kapora dolandırıcılığı; ilan kaldırıldı ve satıcı uyarıldı.',
        rejectCode: 'FRAUD',
        penalty: { level: 'WARNING', reason: 'FRAUD', statement: STATEMENT },
      })
      .expect(204);
    await db().analyticsActiveDay.create({
      data: {
        day: new Date(`${now.toISOString().slice(0, 10)}T00:00:00Z`),
        users: 3,
        monthlyUsers: 42,
      },
    });

    const seller2 = await signedUp(h, TR, 'satici2@example.com');
    await http().get('/v1/admin/tr/transparency').set(bearer(seller2)).expect(403);
    // Dönem başı geçmişte: gece yarısı ve yarıyıl başında da aynı sonuç.
    const from = new Date(now.getTime() - 10 * 86_400_000).toISOString().slice(0, 10);
    const report = await http()
      .get(`/v1/admin/tr/transparency?from=${from}`)
      .set(moderator)
      .expect(200);
    expect(report.body.notices).toMatchObject({ total: 1, medianHours: 3, withPenalty: 1 });
    expect(report.body.notices.byReason.SCAM).toEqual({
      total: 1,
      removed: 1,
      noAction: 0,
      open: 0,
    });
    expect(report.body.ownInitiative).toMatchObject({
      listingRejections: { FRAUD: 1 },
      // Yorum sorguları (dizi alanı `isEmpty`) gerçek veritabanında çalışır; sayılar birim testte.
      reviewsHeld: 0,
      reviewsHidden: 0,
      questionsHidden: 0,
    });
    expect(report.body.penalties).toMatchObject({
      total: 1,
      byLevel: { WARNING: { moderator: 1, automated: 0 } },
      byReason: { FRAUD: 1 },
    });
    expect(report.body.activeRecipients).toEqual({ averageMonthly: 42, days: 1 });
    const empty = await http()
      .get('/v1/admin/tr/transparency?from=2020-01-01&to=2020-06-30')
      .set(moderator)
      .expect(200);
    expect(empty.body).toMatchObject({ from: '2020-01-01', to: '2020-06-30' });
    expect(empty.body.notices.total).toBe(0);

    const exported = await http()
      .post('/v1/admin/tr/transparency/export')
      .set(moderator)
      .send({ from, locale: 'en' })
      .expect(200);
    expect(exported.body.fileName).toMatch(new RegExp(`^transparency-report-tr-${from}-`));
    expect(Buffer.from(exported.body.data, 'base64').subarray(0, 2).toString()).toBe('PK');
    expect(await db().auditLog.count({ where: { action: 'transparency.exported' } })).toBe(1);
  });
});
