import request from 'supertest';
import { withPhone } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/** Faz 1c uçtan uca: kimlik, IBAN ve kurumsal doğrulama ile KYC seviyeleri (gerçek DB + Redis). */
const TR = 'tr.localhost';
const BG = 'bg.localhost';
const TR_PHONE = '+905321234567';
const BG_PHONE = '+359881234567';
const TR_IBAN = 'TR33 0006 1005 1978 6457 8413 26';
const BG_IBAN = 'BG80BNBG96611020345678';

let h: Harness;
const http = () => request(h.app.getHttpServer());
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

beforeAll(async () => {
  h = await createHarness({ BUSINESS_REVIEW_MODE: 'auto', KYC_MAX_IDENTITY_ATTEMPTS_PER_DAY: '3' });
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
});

const trIdentity = {
  nationalId: '10000000146',
  firstName: 'Ayşe',
  lastName: 'Yılmaz',
  birthDate: '1990-01-15',
};

async function verifiedTr(email = 'ayse@example.com', phone = TR_PHONE) {
  const { accessToken } = await withPhone(h, TR, email, phone);
  await http()
    .post('/v1/me/kyc/identity')
    .set(bearer(accessToken))
    .send(trIdentity)
    .expect(200, { status: 'verified' });
  return accessToken;
}

describe('kimlik doğrulama', () => {
  it('telefon doğrulanmadan kimlik doğrulanamaz (seviye 1 gerekir)', async () => {
    const { accessToken } = await withPhone(h, TR, 'a@example.com', TR_PHONE);
    await h.databases.db('TR').user.updateMany({ data: { kycLevel: 0 } });
    const res = await http()
      .post('/v1/me/kyc/identity')
      .set(bearer(accessToken))
      .send(trIdentity)
      .expect(403);
    expect(res.body).toMatchObject({ code: 'kyc.errors.levelRequired' });
    expect(res.body.message).toContain('1');
  });

  it('TR: T.C. kimlik no doğrulanır, şifreli saklanır, ikinci hesapta kullanılamaz', async () => {
    const token = await verifiedTr();
    const status = await http().get('/v1/me/kyc').set(bearer(token)).expect(200);
    expect(status.body).toEqual({
      level: 1,
      identity: 'verified',
      bankAccounts: 0,
      business: null,
      missing: ['bankAccount', 'business'],
    });
    const user = await h.databases.db('TR').user.findFirstOrThrow();
    expect(user.nationalIdEnc).not.toContain('10000000146');
    expect(user.legalNameEnc).not.toContain('Yılmaz');

    await http()
      .post('/v1/me/kyc/identity')
      .set(bearer(token))
      .send(trIdentity)
      .expect(409)
      .expect((res) => expect(res.body.code).toBe('kyc.errors.identityAlreadyVerified'));

    const other = await withPhone(h, TR, 'b@example.com', '+905329876543');
    await http()
      .post('/v1/me/kyc/identity')
      .set(bearer(other.accessToken))
      .send(trIdentity)
      .expect(409)
      .expect((res) => expect(res.body.code).toBe('kyc.errors.identityInUse'));
  });

  it('geçersiz kimlik no, reşit olmayan, reddedilen ve günlük deneme sınırı', async () => {
    const { accessToken } = await withPhone(h, TR, 'c@example.com', TR_PHONE);
    const send = (body: object) =>
      http().post('/v1/me/kyc/identity').set(bearer(accessToken)).send(body);

    await send({ ...trIdentity, nationalId: '10000000147' })
      .expect(400)
      .expect((res) => expect(res.body.code).toBe('kyc.errors.invalidNationalId'));
    await send({ ...trIdentity, birthDate: '2015-01-01' })
      .expect(403)
      .expect((res) => expect(res.body.code).toBe('kyc.errors.underage'));
    await send({ ...trIdentity, lastName: 'Reddet' })
      .expect(422)
      .expect((res) => expect(res.body.code).toBe('kyc.errors.identityRejected'));
    const status = await http().get('/v1/me/kyc').set(bearer(accessToken)).expect(200);
    expect(status.body.identity).toBe('rejected');

    await send({ ...trIdentity, lastName: 'Reddet' }).expect(422);
    await send({ ...trIdentity, lastName: 'Reddet' }).expect(422);
    await send(trIdentity)
      .expect(429)
      .expect((res) => expect(res.body.code).toBe('kyc.errors.tooManyAttempts'));
  });

  it('BG: ЕГН doğum tarihiyle uyuşmalı, Bulgarca hata', async () => {
    const { accessToken } = await withPhone(h, BG, 'ivan@example.bg', BG_PHONE);
    const send = (body: object) =>
      http().post('/v1/me/kyc/identity').set('Host', BG).set(bearer(accessToken)).send(body);
    const egn = { nationalId: '9001151230', firstName: 'Иван', lastName: 'Петров' };

    const mismatch = await send({ ...egn, birthDate: '1990-01-16' }).expect(400);
    expect(mismatch.body.message).toMatch(/[А-я]/);
    await send({ ...egn, nationalId: '10000000146', birthDate: '1990-01-15' }).expect(400);
    await send({ ...egn, birthDate: '1990-01-15' }).expect(200, { status: 'verified' });
    expect(await h.databases.db('TR').identityVerification.count()).toBe(0);
  });
});

describe('banka hesabı (IBAN)', () => {
  it('kimlik doğrulanmadan IBAN eklenemez', async () => {
    const { accessToken } = await withPhone(h, TR, 'd@example.com', TR_PHONE);
    await http()
      .post('/v1/me/bank-accounts')
      .set(bearer(accessToken))
      .send({ iban: TR_IBAN, holderName: 'Ayşe Yılmaz' })
      .expect(403)
      .expect((res) => expect(res.body.code).toBe('kyc.errors.identityRequired'));
  });

  it('ad eşleşen TR IBAN eklenir, seviye 2 olur; maskeli listelenir; silinince seviye düşer', async () => {
    const token = await verifiedTr();
    const send = (body: object) =>
      http().post('/v1/me/bank-accounts').set(bearer(token)).send(body);

    await send({ iban: BG_IBAN, holderName: 'Ayşe Yılmaz' })
      .expect(400)
      .expect((res) => expect(res.body.code).toBe('kyc.errors.invalidIban'));
    await send({ iban: 'TR330006100519786457841327', holderName: 'Ayşe Yılmaz' }).expect(400);
    await send({ iban: TR_IBAN, holderName: 'Mehmet Yılmaz' })
      .expect(422)
      .expect((res) => expect(res.body.code).toBe('kyc.errors.ibanNameMismatch'));

    // Büyük/küçük harf, Türkçe karakter ve ad sırası farkı kabul edilir.
    const added = await send({ iban: TR_IBAN, holderName: 'YILMAZ AYSE' }).expect(201);
    expect(added.body).toMatchObject({
      country: 'TR',
      ibanMasked: 'TR** **** 1326',
      last4: '1326',
      isDefault: true,
      verified: true,
    });
    expect(added.body.id).toMatch(/^tr_/);
    await send({ iban: TR_IBAN, holderName: 'Ayşe Yılmaz' })
      .expect(409)
      .expect((res) => expect(res.body.code).toBe('kyc.errors.ibanExists'));

    const me = await http().get('/v1/me').set(bearer(token)).expect(200);
    expect(me.body.kycLevel).toBe(2);
    const row = await h.databases.db('TR').bankAccount.findFirstOrThrow();
    expect(row.ibanEnc).not.toContain('1978645784');

    const list = await http().get('/v1/me/bank-accounts').set(bearer(token)).expect(200);
    expect(list.body).toHaveLength(1);
    expect(JSON.stringify(list.body)).not.toContain('19786457');

    await http()
      .delete('/v1/me/bank-accounts/tr_00000000-0000-7000-8000-000000000000')
      .set(bearer(token))
      .expect(404);
    await http().delete(`/v1/me/bank-accounts/${added.body.id}`).set(bearer(token)).expect(204);
    const after = await http().get('/v1/me/kyc').set(bearer(token)).expect(200);
    expect(after.body).toMatchObject({ level: 1, bankAccounts: 0 });
  });

  it('başka hesapta kayıtlı IBAN eklenemez', async () => {
    const first = await verifiedTr();
    await http()
      .post('/v1/me/bank-accounts')
      .set(bearer(first))
      .send({ iban: TR_IBAN, holderName: 'Ayşe Yılmaz' })
      .expect(201);

    const { accessToken } = await withPhone(h, TR, 'e@example.com', '+905329876543');
    await http()
      .post('/v1/me/kyc/identity')
      .set(bearer(accessToken))
      .send({ ...trIdentity, nationalId: '12345678950' })
      .expect(200);
    await http()
      .post('/v1/me/bank-accounts')
      .set(bearer(accessToken))
      .send({ iban: TR_IBAN, holderName: 'Ayşe Yılmaz' })
      .expect(409)
      .expect((res) => expect(res.body.code).toBe('kyc.errors.ibanInUse'));
  });

  it('BG: Kiril adla doğrulanmış kimliğe Latin harfli IBAN sahibi adı eşleşir', async () => {
    const { accessToken } = await withPhone(h, BG, 'maria@example.bg', BG_PHONE);
    const auth = { Host: BG, ...bearer(accessToken) };
    await http()
      .post('/v1/me/kyc/identity')
      .set(auth)
      .send({
        nationalId: '9001151230',
        firstName: 'Мария',
        lastName: 'Иванова',
        birthDate: '1990-01-15',
      })
      .expect(200);
    const added = await http()
      .post('/v1/me/bank-accounts')
      .set(auth)
      .send({ iban: BG_IBAN, holderName: 'MARIA IVANOVA' })
      .expect(201);
    expect(added.body).toMatchObject({ country: 'BG', ibanMasked: 'BG** **** 5678' });
    expect(added.body.id).toMatch(/^bg_/);
  });
});

describe('kurumsal hesap', () => {
  const company = {
    taxIdType: 'VKN',
    taxId: '1234567890',
    legalName: 'Yılmaz Ticaret Ltd. Şti.',
    taxOffice: 'Kadıköy',
    addressLine: 'Moda Cad. No: 1',
    city: 'İstanbul',
    district: 'Kadıköy',
    postalCode: '34710',
    invoiceEmail: 'fatura@example.com',
  };

  it('bilgiler → belge yükleme → gönderim → onay (otomatik) → seviye 3, değiştirilemez', async () => {
    const token = await verifiedTr();
    const auth = bearer(token);
    await http()
      .post('/v1/me/bank-accounts')
      .set(auth)
      .send({ iban: TR_IBAN, holderName: 'Ayşe Yılmaz' })
      .expect(201);
    await http().get('/v1/me/business').set(auth).expect(200, {});

    await http()
      .post('/v1/me/business/submit')
      .set(auth)
      .send({ documentKeys: ['x'] })
      .expect(409)
      .expect((res) => expect(res.body.code).toBe('kyc.errors.businessMissing'));
    await http()
      .put('/v1/me/business')
      .set(auth)
      .send({ ...company, taxId: '1234567891' })
      .expect(400)
      .expect((res) => expect(res.body.code).toBe('kyc.errors.invalidTaxId'));
    await http()
      .put('/v1/me/business')
      .set(auth)
      .send({ ...company, taxIdType: 'EIK', taxId: '121775454' })
      .expect(400);
    const saved = await http().put('/v1/me/business').set(auth).send(company).expect(200);
    expect(saved.body).toMatchObject({ status: 'DRAFT', taxIdLast4: '7890', documentCount: 0 });

    await http()
      .post('/v1/me/business/documents/upload-url')
      .set(auth)
      .send({ contentType: 'application/zip', size: 100 })
      .expect(400);
    await http()
      .post('/v1/me/business/documents/upload-url')
      .set(auth)
      .send({ contentType: 'application/pdf', size: 11 * 1024 * 1024 })
      .expect(400)
      .expect((res) => expect(res.body.code).toBe('kyc.errors.invalidDocument'));
    const ticket = await http()
      .post('/v1/me/business/documents/upload-url')
      .set(auth)
      .send({ contentType: 'application/pdf', size: 2048 })
      .expect(200);
    expect(ticket.body.key).toMatch(/^kyc\/business\/tr\/[\w-]+\/[\w-]+\.pdf$/);
    expect(ticket.body.headers).toEqual({
      'Content-Type': 'application/pdf',
      'Content-Length': '2048',
    });

    // Yüklenmemiş veya başkasının önekiyle belge kabul edilmez.
    await http()
      .post('/v1/me/business/submit')
      .set(auth)
      .send({ documentKeys: [ticket.body.key] })
      .expect(422)
      .expect((res) => expect(res.body.code).toBe('kyc.errors.documentMissing'));
    h.storage.objects.set('kyc/business/tr/someone/else.pdf', {
      contentType: 'application/pdf',
      size: 1,
    });
    await http()
      .post('/v1/me/business/submit')
      .set(auth)
      .send({ documentKeys: ['kyc/business/tr/someone/else.pdf'] })
      .expect(422);

    h.storage.objects.set(ticket.body.key, { contentType: 'application/pdf', size: 2048 });
    const submitted = await http()
      .post('/v1/me/business/submit')
      .set(auth)
      .send({ documentKeys: [ticket.body.key] })
      .expect(200);
    expect(submitted.body).toMatchObject({ status: 'APPROVED', documentCount: 1 });

    const me = await http().get('/v1/me').set(auth).expect(200);
    expect(me.body).toMatchObject({ kycLevel: 3 });
    const status = await http().get('/v1/me/kyc').set(auth).expect(200);
    expect(status.body).toMatchObject({ level: 3, business: 'APPROVED', missing: [] });
    const user = await h.databases.db('TR').user.findFirstOrThrow();
    expect(user.type).toBe('BUSINESS');

    await http()
      .put('/v1/me/business')
      .set(auth)
      .send(company)
      .expect(409)
      .expect((res) => expect(res.body.code).toBe('kyc.errors.businessLocked'));
  });

  it('şahıs şirketinde vergi no kendi T.C. kimlik no olmalı; vergi no tek mağazada', async () => {
    const token = await verifiedTr();
    await http()
      .put('/v1/me/business')
      .set(bearer(token))
      .send({ ...company, taxIdType: 'TCKN', taxId: '12345678950' })
      .expect(422)
      .expect((res) => expect(res.body.code).toBe('kyc.errors.taxIdMismatch'));
    await http()
      .put('/v1/me/business')
      .set(bearer(token))
      .send({ ...company, taxIdType: 'TCKN', taxId: '10000000146' })
      .expect(200);

    const { accessToken } = await withPhone(h, TR, 'f@example.com', '+905329876543');
    await http()
      .post('/v1/me/kyc/identity')
      .set(bearer(accessToken))
      .send({ ...trIdentity, nationalId: '12345678950' })
      .expect(200);
    await http().put('/v1/me/business').set(bearer(accessToken)).send(company).expect(200);
    await http()
      .put('/v1/me/business')
      .set(bearer(token))
      .send(company)
      .expect(409)
      .expect((res) => expect(res.body.code).toBe('kyc.errors.taxIdInUse'));
  });

  it('BG: ЕИК kabul edilir, VKN reddedilir', async () => {
    const { accessToken } = await withPhone(h, BG, 'firma@example.bg', BG_PHONE);
    const auth = { Host: BG, ...bearer(accessToken) };
    await http()
      .post('/v1/me/kyc/identity')
      .set(auth)
      .send({
        nationalId: '9001151230',
        firstName: 'Иван',
        lastName: 'Петров',
        birthDate: '1990-01-15',
      })
      .expect(200);
    await http().put('/v1/me/business').set(auth).send(company).expect(400);
    await http()
      .put('/v1/me/business')
      .set(auth)
      .send({ ...company, taxIdType: 'EIK', taxId: '121775454', vatNumber: 'BG121775454' })
      .expect(200);
  });
});
