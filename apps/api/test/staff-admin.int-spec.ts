import request from 'supertest';
import { enableTotp, signedUp, staffSession, withPhone } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Faz 8a (ADR-0052): kullanıcı arama ve ayrıntı (maskeli kişisel veri, denetim kaydı), panelden
 * personel rolü, kurumsal belge incelemesi (KYC seviye 3) ve denetim kaydı görüntüleyici.
 */
const TR = 'tr.localhost';
const TR_PHONE = '+905321234567';
const TR_IBAN = 'TR33 0006 1005 1978 6457 8413 26';

let h: Harness;
const http = () => request(h.app.getHttpServer());
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const uuid = (publicId: string) => publicId.replace(/^[a-z]{2}_/, '');
const db = () => h.databases.db('TR');

beforeAll(async () => {
  h = await createHarness({ BUSINESS_REVIEW_MODE: 'manual' });
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
});

describe('kullanıcı arama ve ayrıntı', () => {
  it('e-posta, telefon, kimlik ve adla bulur; ayrıntı maskeli ve denetlenir', async () => {
    const user = await withPhone(h, TR, 'ali.veli@example.com', TR_PHONE);
    const mod = bearer(await staffSession(h, 'mod@example.com', ['MODERATOR'], ['TR']));
    const userId = uuid(user.user.id);

    for (const q of ['Ali.Veli@example.com', '0532 123 45 67', user.user.id, userId]) {
      const res = await http().get('/v1/admin/tr/users').query({ q }).set(mod).expect(200);
      expect(res.body.items.map((u: { id: string }) => u.id)).toEqual([userId]);
    }
    const found = await http().get('/v1/admin/tr/users').query({ q: 'ali' }).set(mod).expect(200);
    expect(found.body).toMatchObject({ hasMore: false, items: [] });
    const byName = await http()
      .get('/v1/admin/tr/users')
      .query({ q: 'test kull' })
      .set(mod)
      .expect(200);
    expect(byName.body.items).toHaveLength(2);
    const staffOnly = await http().get('/v1/admin/tr/users?staff=1').set(mod).expect(200);
    expect(staffOnly.body.items).toHaveLength(1);
    expect(staffOnly.body.items[0]).toMatchObject({ staffRoles: ['MODERATOR'] });

    const detail = await http().get(`/v1/admin/tr/users/${userId}`).set(mod).expect(200);
    expect(detail.body).toMatchObject({
      publicId: user.user.id,
      email: 'al******@example.com',
      phone: '+90********67',
      phoneVerified: true,
      kycLevel: 1,
      status: 'ACTIVE',
      twoFactorEnabled: false,
      business: null,
      counts: { listings: 0, ordersAsBuyer: 0, openDisputes: 0, activePenalties: 0 },
    });
    const viewed = await db().auditLog.findFirst({ where: { action: 'staff.user_viewed' } });
    expect(viewed).toMatchObject({ targetId: userId });

    // Katalog yöneticisi kullanıcıları göremez.
    const catalog = bearer(await staffSession(h, 'cat@example.com', ['CATALOG_ADMIN'], ['TR']));
    await http().get('/v1/admin/tr/users').set(catalog).expect(403);
  });
});

describe('personel rolleri', () => {
  it('yalnızca ADMIN; 2FA ister, kendi rolünü ve yönetmediği marketi değiştiremez', async () => {
    const admin = await staffSession(h, 'admin@example.com', ['ADMIN'], ['TR']);
    const target = await signedUp(h, TR, 'finans@example.com');
    const targetId = uuid(target.user.id);
    const finance = { roles: ['FINANCE'], markets: ['TR'] };

    const mod = bearer(await staffSession(h, 'mod@example.com', ['MODERATOR'], ['TR']));
    await http().put(`/v1/admin/tr/users/${targetId}/roles`).set(mod).send(finance).expect(403);

    const no2fa = await http()
      .put(`/v1/admin/tr/users/${targetId}/roles`)
      .set(bearer(admin))
      .send(finance)
      .expect(409);
    expect(no2fa.body.code).toBe('staff.errors.twoFactorRequired');
    await enableTotp(h, target.accessToken);

    const bg = await http()
      .put(`/v1/admin/tr/users/${targetId}/roles`)
      .set(bearer(admin))
      .send({ roles: ['FINANCE'], markets: ['BG'] })
      .expect(403);
    expect(bg.body.code).toBe('staff.errors.marketForbidden');
    const empty = await http()
      .put(`/v1/admin/tr/users/${targetId}/roles`)
      .set(bearer(admin))
      .send({ roles: ['FINANCE'], markets: [] })
      .expect(422);
    expect(empty.body.code).toBe('staff.errors.marketsRequired');

    const granted = await http()
      .put(`/v1/admin/tr/users/${targetId}/roles`)
      .set(bearer(admin))
      .send(finance)
      .expect(200);
    expect(granted.body).toEqual({ staffRoles: ['FINANCE'], staffMarkets: ['TR'] });

    const adminId = (await db().user.findFirstOrThrow({ where: { staffRoles: { has: 'ADMIN' } } }))
      .id;
    const self = await http()
      .put(`/v1/admin/tr/users/${adminId}/roles`)
      .set(bearer(admin))
      .send({ roles: [], markets: [] })
      .expect(409);
    expect(self.body.code).toBe('staff.errors.selfRoles');

    // Başka marketteki yetki korunur; rol kaldırılınca marketler de boşalır.
    await db().user.update({ where: { id: targetId }, data: { staffMarkets: ['TR', 'BG'] } });
    const kept = await http()
      .put(`/v1/admin/tr/users/${targetId}/roles`)
      .set(bearer(admin))
      .send({ roles: ['FINANCE', 'RISK'], markets: [] })
      .expect(200);
    expect(kept.body).toEqual({ staffRoles: ['FINANCE', 'RISK'], staffMarkets: ['BG'] });
    await http()
      .put(`/v1/admin/tr/users/${targetId}/roles`)
      .set(bearer(admin))
      .send({ roles: [], markets: [] })
      .expect(200, { staffRoles: [], staffMarkets: [] });

    const log = await http()
      .get('/v1/admin/tr/audit-log')
      .query({ action: 'staff', target: target.user.id })
      .set(bearer(admin))
      .expect(200);
    expect(log.body.items).toHaveLength(3);
    expect(log.body.items[2]).toMatchObject({
      action: 'staff.role_granted',
      actorId: adminId,
      actorName: 'Test Kullanıcı',
      metadata: { roles: ['FINANCE'], markets: ['TR'], previousRoles: [], via: 'panel' },
    });
    expect(log.body.groups).toContain('kyc');
    const invalid = await http()
      .get('/v1/admin/tr/audit-log?actor=nope')
      .set(bearer(admin))
      .expect(200);
    expect(invalid.body.items).toEqual([]);
    await http().get('/v1/admin/tr/audit-log').set(mod).expect(403);
  });
});

describe('kurumsal belge incelemesi', () => {
  const company = {
    taxIdType: 'VKN',
    taxId: '1234567890',
    legalName: 'Yılmaz Ticaret Ltd. Şti.',
    taxOffice: 'Kadıköy',
    addressLine: 'Moda Cad. No: 1',
    city: 'İstanbul',
  };

  async function submitted() {
    const { accessToken } = await withPhone(h, TR, 'ayse@example.com', TR_PHONE);
    const auth = bearer(accessToken);
    await http()
      .post('/v1/me/kyc/identity')
      .set(auth)
      .send({
        nationalId: '10000000146',
        firstName: 'Ayşe',
        lastName: 'Yılmaz',
        birthDate: '1990-01-15',
      })
      .expect(200);
    await http()
      .post('/v1/me/bank-accounts')
      .set(auth)
      .send({ iban: TR_IBAN, holderName: 'Ayşe Yılmaz' })
      .expect(201);
    await http().put('/v1/me/business').set(auth).send(company).expect(200);
    const ticket = await http()
      .post('/v1/me/business/documents/upload-url')
      .set(auth)
      .send({ contentType: 'application/pdf', size: 2048 })
      .expect(200);
    h.storage.objects.set(ticket.body.key, { contentType: 'application/pdf', size: 2048 });
    const res = await http()
      .post('/v1/me/business/submit')
      .set(auth)
      .send({ documentKeys: [ticket.body.key] })
      .expect(200);
    expect(res.body.status).toBe('PENDING');
    return auth;
  }

  it('ret gerekçesi kullanıcıya gider; yeniden gönderim onaylanınca seviye 3', async () => {
    const owner = await submitted();
    const risk = bearer(await staffSession(h, 'risk@example.com', ['RISK'], ['TR']));
    const mod = bearer(await staffSession(h, 'mod@example.com', ['MODERATOR'], ['TR']));
    await http().get('/v1/admin/tr/business-reviews').set(mod).expect(403);

    const queue = await http().get('/v1/admin/tr/business-reviews').set(risk).expect(200);
    expect(queue.body.items).toHaveLength(1);
    const userId = queue.body.items[0].userId as string;
    expect(queue.body.items[0]).toMatchObject({ legalName: company.legalName, documentCount: 1 });

    const detail = await http()
      .get(`/v1/admin/tr/business-reviews/${userId}`)
      .set(risk)
      .expect(200);
    expect(detail.body).toMatchObject({
      taxId: '1234567890',
      status: 'PENDING',
      owner: { verifiedName: 'Ayşe Yılmaz', identityVerified: true, kycLevel: 2 },
    });
    expect(detail.body.documents).toHaveLength(1);
    expect(detail.body.documents[0]).toMatchObject({ index: 0, type: 'pdf' });

    await http()
      .post(`/v1/admin/tr/business-reviews/${userId}/reject`)
      .set(risk)
      .send({ note: 'kısa' })
      .expect(400);
    const note = 'Vergi levhası okunmuyor; net bir tarama yükleyin.';
    await http()
      .post(`/v1/admin/tr/business-reviews/${userId}/reject`)
      .set(risk)
      .send({ note })
      .expect(204);
    const again = await http()
      .post(`/v1/admin/tr/business-reviews/${userId}/approve`)
      .set(risk)
      .expect(409);
    expect(again.body.code).toBe('kyc.errors.businessNotPending');
    const mine = await http().get('/v1/me/business').set(owner).expect(200);
    expect(mine.body).toMatchObject({ status: 'REJECTED', reviewNote: note });
    expect(
      await db().notification.findFirst({ where: { userId, type: 'businessReviewed' } }),
    ).toMatchObject({ data: { decision: 'REJECTED' } });

    // Kullanıcı düzeltip yeniden gönderir; onay seviye 3 ve kurumsal hesap yapar.
    const ticket = await http()
      .post('/v1/me/business/documents/upload-url')
      .set(owner)
      .send({ contentType: 'image/png', size: 4096 })
      .expect(200);
    h.storage.objects.set(ticket.body.key, { contentType: 'image/png', size: 4096 });
    await http()
      .post('/v1/me/business/submit')
      .set(owner)
      .send({ documentKeys: [ticket.body.key] })
      .expect(200);
    await http().post(`/v1/admin/tr/business-reviews/${userId}/approve`).set(risk).expect(204);
    expect(await db().user.findUniqueOrThrow({ where: { id: userId } })).toMatchObject({
      kycLevel: 3,
      type: 'BUSINESS',
    });
    const approved = await http()
      .get('/v1/admin/tr/business-reviews?status=APPROVED')
      .set(risk)
      .expect(200);
    expect(approved.body.items).toHaveLength(1);
    const actions = await db().auditLog.findMany({
      where: { targetId: userId, action: { startsWith: 'kyc.business_' } },
      orderBy: { createdAt: 'asc' },
    });
    expect(actions.map((a) => a.action)).toEqual([
      'kyc.business_saved',
      'kyc.business_submitted',
      'kyc.business_viewed',
      'kyc.business_rejected',
      'kyc.business_submitted',
      'kyc.business_approved',
    ]);
  });
});

describe('bekleyen işler (vitrin 3)', () => {
  it('personel yalnızca rolünün kuyruklarını, seçili marketin sayılarıyla görür', async () => {
    const seller = await signedUp(h, TR, 'satici@example.com');
    await db().supportTicket.create({
      data: {
        userId: uuid(seller.user.id),
        category: 'OTHER',
        subject: 'Kargom gelmedi',
        status: 'OPEN',
        locale: 'tr',
      },
    });
    const support = bearer(await staffSession(h, 'destek@example.com', ['SUPPORT'], ['TR', 'BG']));
    const tr = await http().get('/v1/admin/tr/work-queues').set(support).expect(200);
    expect(tr.body.items).toEqual([
      { key: 'support', count: 1 },
      { key: 'mediation', count: 0 },
    ]);
    const bg = await http().get('/v1/admin/bg/work-queues').set(support).expect(200);
    expect(bg.body.items[0]).toEqual({ key: 'support', count: 0 });

    // Yönetici bütün kuyrukları görür: her sorgu gerçek veritabanında çalışır.
    const admin = bearer(await staffSession(h, 'yonetici@example.com', ['ADMIN'], ['TR']));
    const all = await http().get('/v1/admin/tr/work-queues').set(admin).expect(200);
    expect(all.body.items).toHaveLength(16);
    await http().get('/v1/admin/tr/work-queues').set(bearer(seller.accessToken)).expect(403);
  });
});
