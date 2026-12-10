import request from 'supertest';
import { PrivacyJobs } from '../src/privacy/privacy-jobs.service.js';
import { PASSWORD, withPhone } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Faz 1d uçtan uca: Faz 1 kabul kriteri (kayıt → SMS doğrulama → giriş → profil düzenleme),
 * rıza kayıtları, veri indirme ve hesap silme (gerçek DB + Redis).
 */
const TR = 'tr.localhost';
const BG = 'bg.localhost';
const DAY_MS = 86_400_000;

let h: Harness;
let jobs: PrivacyJobs;
const http = () => request(h.app.getHttpServer());
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

beforeAll(async () => {
  h = await createHarness();
  jobs = h.app.get(PrivacyJobs);
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
});

describe('Faz 1 kabul: kayıt → SMS → giriş → profil düzenleme', () => {
  it('profil düzenlenir, rozet ve güven puanı açık profilde görünür', async () => {
    const { accessToken, user } = await withPhone(h, TR, 'ayse@example.com', '+905321234567');

    const updated = await http()
      .patch('/v1/me/profile')
      .set(bearer(accessToken))
      .send({ displayName: 'Ayşe Y.', bio: 'Vintage saat koleksiyoncusu', locale: 'en' })
      .expect(200);
    expect(updated.body).toMatchObject({
      displayName: 'Ayşe Y.',
      bio: 'Vintage saat koleksiyoncusu',
      locale: 'en',
      phoneVerified: true,
      kycLevel: 1,
      badges: ['phoneVerified', 'newMember'],
      trustScore: 25,
    });
    await http().patch('/v1/me/profile').set(bearer(accessToken)).send({}).expect(400);
    await http()
      .patch('/v1/me/profile')
      .set(bearer(accessToken))
      .send({ displayName: 'A' })
      .expect(400);

    const pub = await http().get(`/v1/users/${user.id}`).expect(200);
    expect(pub.body).toMatchObject({
      id: user.id,
      displayName: 'Ayşe Y.',
      bio: 'Vintage saat koleksiyoncusu',
      badges: ['phoneVerified', 'newMember'],
      trustScore: 25,
      stats: { completedSales: 0, successRate: null },
    });
    expect(JSON.stringify(pub.body)).not.toMatch(/example\.com|5321234567/);
    await http().get('/v1/users/tr_00000000-0000-7000-8000-000000000000').expect(404);
  });

  it('profil fotoğrafı: yükleme adresi → bağlama → değiştirme → kaldırma', async () => {
    const { accessToken } = await withPhone(h, BG, 'ivan@example.bg', '+359881234567');
    const auth = { Host: BG, ...bearer(accessToken) };
    const upload = async (type: string) => {
      const res = await http()
        .post('/v1/me/avatar/upload-url')
        .set(auth)
        .send({ contentType: type, size: 1000 })
        .expect(200);
      h.storage.objects.set(res.body.key, { contentType: type, size: 1000 });
      return res.body.key as string;
    };
    const first = await upload('image/png');
    expect(first).toMatch(/^avatars\/bg\//);
    const set = await http().put('/v1/me/avatar').set(auth).send({ key: first }).expect(200);
    expect(set.body.avatarUrl).toContain(first);

    const second = await upload('image/webp');
    await http().put('/v1/me/avatar').set(auth).send({ key: second }).expect(200);
    expect(h.storage.objects.has(first)).toBe(false);

    await http().delete('/v1/me/avatar').set(auth).expect(204);
    expect(h.storage.objects.has(second)).toBe(false);
    const me = await http().get('/v1/me').set(auth).expect(200);
    expect(me.body.avatarUrl).toBeNull();
  });
});

describe('rıza kayıtları', () => {
  it('kayıtta koşullar ve aydınlatma metni sürümüyle; pazarlama izni verilip geri alınır', async () => {
    const { accessToken } = await withPhone(h, TR, 'riza@example.com', '+905321234567');
    const consents = await http().get('/v1/me/consents').set(bearer(accessToken)).expect(200);
    expect(consents.body).toEqual([
      expect.objectContaining({ type: 'TERMS', granted: true, version: '2026-12-07' }),
      expect.objectContaining({ type: 'PRIVACY_NOTICE', granted: true, version: '2026-12-07' }),
      expect.objectContaining({ type: 'MARKETING_CONSENT', granted: false, version: null }),
    ]);

    await http()
      .put('/v1/me/consents/marketing')
      .set(bearer(accessToken))
      .send({ granted: true })
      .expect(200);
    const off = await http()
      .put('/v1/me/consents/marketing')
      .set(bearer(accessToken))
      .send({ granted: false })
      .expect(200);
    expect(off.body[2]).toMatchObject({
      type: 'MARKETING_CONSENT',
      granted: false,
      version: '2026-12-07',
    });
    // Yalnızca ekleme: koşullar + aydınlatma + iki pazarlama kararı.
    expect(await h.databases.db('TR').consent.count()).toBe(4);
  });

  it('kayıtta pazarlama izni isteğe bağlı verilebilir', async () => {
    await http()
      .post('/v1/auth/register')
      .set('Host', BG)
      .send({
        email: 'mkt@example.bg',
        password: PASSWORD,
        displayName: 'Мария',
        acceptTerms: true,
        marketingOptIn: true,
      })
      .expect(202);
    const docs = await h.databases.db('BG').consent.findMany({ include: { document: true } });
    expect(docs.map((c) => c.document.type).sort()).toEqual([
      'MARKETING_CONSENT',
      'PRIVACY_NOTICE',
      'TERMS',
    ]);
    expect(docs.every((c) => c.document.locale === 'bg' && c.ipHash !== null)).toBe(true);
  });
});

describe('veri indirme', () => {
  it('talep → iş → dosya ve e-postadaki bağlantı; günde bir talep', async () => {
    const { accessToken } = await withPhone(h, TR, 'export@example.com', '+905321234567');
    const requested = await http().post('/v1/me/data-export').set(bearer(accessToken)).expect(202);
    expect(requested.body).toMatchObject({ status: 'PENDING' });
    await http()
      .post('/v1/me/data-export')
      .set(bearer(accessToken))
      .expect(429)
      .expect((res) => expect(res.body.code).toBe('profile.errors.exportTooSoon'));

    const row = await h.databases
      .db('TR')
      .dataRequest.findFirstOrThrow({ where: { type: 'EXPORT' } });
    await jobs.processExport('TR', row.id);
    await jobs.processExport('TR', row.id); // tekrar çalışması bir şey değiştirmez

    const done = await h.databases
      .db('TR')
      .dataRequest.findUniqueOrThrow({ where: { id: row.id } });
    expect(done.status).toBe('COMPLETED');
    const file = JSON.parse(h.storage.bodies.get(done.fileKey!)!);
    expect(file).toMatchObject({
      format: 'argus-data-export/1',
      account: { email: 'export@example.com', phone: '+905321234567', market: 'TR' },
      profile: { displayName: 'Test Kullanıcı' },
    });
    expect(file.consents).toHaveLength(2);
    expect(file.activity.map((a: { action: string }) => a.action)).toContain('auth.phone_verified');

    const mail = h.mail.sent.at(-1)!;
    expect(mail.to).toBe('export@example.com');
    expect(mail.subject).toBe('Verileriniz indirilmeye hazır');
    expect(mail.text).toContain(`http://storage.test/${done.fileKey}?expires=604800`);

    const list = await http().get('/v1/me/data-requests').set(bearer(accessToken)).expect(200);
    expect(list.body[0]).toMatchObject({ type: 'EXPORT', status: 'COMPLETED' });

    // Bağlantı süresi dolunca dosya silinir.
    const result = await jobs.sweep(new Date(Date.now() + 8 * DAY_MS));
    expect(result).toEqual({ anonymized: 0, expiredExports: 1 });
    expect(h.storage.objects.has(done.fileKey!)).toBe(false);
  });
});

describe('hesap silme', () => {
  it('parola ister; oturumlar kapanır; giriş yapıp iptal edilebilir', async () => {
    const { accessToken, refreshToken, user } = await withPhone(
      h,
      TR,
      'sil@example.com',
      '+905321234567',
    );
    await http()
      .post('/v1/me/delete')
      .set(bearer(accessToken))
      .send({ password: 'yanlis-parola-123' })
      .expect(403)
      .expect((res) => expect(res.body.code).toBe('profile.errors.invalidPassword'));

    const res = await http()
      .post('/v1/me/delete')
      .set(bearer(accessToken))
      .send({ password: PASSWORD })
      .expect(202);
    expect(res.body.status).toBe('scheduled');
    const days = (new Date(res.body.scheduledFor).getTime() - Date.now()) / DAY_MS;
    expect(Math.round(days)).toBe(30);
    expect(h.mail.sent.at(-1)!.subject).toBe('Hesap silme talebiniz alındı');

    await http().get('/v1/me').set(bearer(accessToken)).expect(401);
    await http().post('/v1/auth/refresh').send({ refreshToken }).expect(401);
    await http().get(`/v1/users/${user.id}`).expect(404);

    const login = await http()
      .post('/v1/auth/login')
      .set('Host', TR)
      .send({ email: 'sil@example.com', password: PASSWORD })
      .expect(200);
    const token = login.body.accessToken as string;
    const me = await http().get('/v1/me').set(bearer(token)).expect(200);
    expect(me.body).toMatchObject({
      status: 'PENDING_DELETION',
      deletionScheduledFor: res.body.scheduledFor,
    });
    await http()
      .post('/v1/me/kyc/identity')
      .set(bearer(token))
      .send({ nationalId: '10000000146', firstName: 'A', lastName: 'B', birthDate: '1990-01-15' })
      .expect(403)
      .expect((r) => expect(r.body.code).toBe('profile.errors.deletionPending'));
    await http().post('/v1/me/delete').set(bearer(token)).send({ password: PASSWORD }).expect(409);

    await http().post('/v1/me/delete/cancel').set(bearer(token)).expect(204);
    await http().post('/v1/me/delete/cancel').set(bearer(token)).expect(409);
    await http().get(`/v1/users/${user.id}`).expect(200);
    expect(await jobs.sweep(new Date(Date.now() + 31 * DAY_MS))).toEqual({
      anonymized: 0,
      expiredExports: 0,
    });
  });

  it('bekleme süresi dolunca anonimleşir; e-posta ve telefon yeniden kullanılabilir', async () => {
    const { accessToken, user } = await withPhone(h, TR, 'gone@example.com', '+905321234567');
    await http()
      .put('/v1/me/consents/marketing')
      .set(bearer(accessToken))
      .send({ granted: true })
      .expect(200);
    await http()
      .post('/v1/me/delete')
      .set(bearer(accessToken))
      .send({ password: PASSWORD })
      .expect(202);

    expect(await jobs.sweep(new Date(Date.now() + 29 * DAY_MS))).toMatchObject({ anonymized: 0 });
    expect(await jobs.sweep(new Date(Date.now() + 31 * DAY_MS))).toMatchObject({ anonymized: 1 });

    const db = h.databases.db('TR');
    const row = await db.user.findFirstOrThrow();
    expect(row).toMatchObject({
      status: 'DELETED',
      emailEnc: '',
      phoneHash: null,
      phoneEnc: null,
      passwordHash: '',
      kycLevel: 0,
    });
    expect(await db.profile.count()).toBe(0);
    expect(await db.session.count()).toBe(0);
    // Rıza ve denetim kayıtları ispat için kalır.
    expect(await db.consent.count()).toBe(3);
    expect(await db.auditLog.count({ where: { action: 'privacy.account_anonymized' } })).toBe(1);
    expect(h.mail.sent.at(-1)!.subject).toBe('Hesabınız silindi');

    await http().get(`/v1/users/${user.id}`).expect(404);
    await http()
      .post('/v1/auth/login')
      .set('Host', TR)
      .send({ email: 'gone@example.com', password: PASSWORD })
      .expect(401);
    // Aynı e-posta ve telefonla yeni hesap açılabilir.
    await withPhone(h, TR, 'gone@example.com', '+905321234567');
  });

  it('iki adımlı doğrulama açıksa kod da istenir', async () => {
    const { accessToken } = await withPhone(h, TR, 'mfa@example.com', '+905321234567');
    await h.databases
      .db('TR')
      .user.updateMany({ data: { totpEnabledAt: new Date(), totpSecretEnc: 'x' } });
    await http()
      .post('/v1/me/delete')
      .set(bearer(accessToken))
      .send({ password: PASSWORD })
      .expect(403)
      .expect((res) => expect(res.body.code).toBe('profile.errors.secondFactorRequired'));
    await http()
      .post('/v1/me/delete')
      .set(bearer(accessToken))
      .send({ password: PASSWORD, code: 'abcdefghij' })
      .expect(403)
      .expect((res) => expect(res.body.code).toBe('profile.errors.invalidSecondFactor'));
  });
});
