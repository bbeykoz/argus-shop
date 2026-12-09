import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { DigitalCrypto } from '../src/digital/digital-crypto.service.js';
import { signedUp, withPhone, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/** Faz 6a (ADR-0037): dijital kod deposu, gerçek veritabanında kör dizin tekilliği. */
const TR = 'tr.localhost';
const EPIN = stableId('category:digital.epin');
let h: Harness;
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

async function epinListing(owner: Session, deliveryType = 'instant') {
  const row = await h.databases.db('TR').listing.create({
    data: {
      id: randomUUID(),
      sellerId: uuid(owner.user.id),
      categoryId: EPIN,
      status: 'ACTIVE',
      title: 'Valorant 1000 VP',
      description: 'Anında teslim e-pin kodu.',
      originalLocale: 'tr',
      attributes: { deliveryType, game: 'valorant', denomination: '1000 VP' },
      priceMinor: 25_000n,
      currency: 'TRY',
      delivery: ['DIGITAL'],
      safePayment: true,
      publishedAt: new Date(),
      expiresAt: new Date(Date.now() + 30 * 86_400_000),
    },
  });
  return row.id;
}

describe('dijital kod deposu', () => {
  it('CSV yükleme, şifreli saklama, markette tekillik, liste ve silme', async () => {
    const owner = await withPhone(h, TR, 'epin@example.com', '+905321234567');
    const listingId = await epinListing(owner);
    const codes = `/v1/me/listings/${listingId}/codes`;

    const uploaded = await http()
      .post(codes)
      .set(bearer(owner))
      .send({ text: 'kod;tutar\nVLRT-AAAA-1111;1000\nVLRT-BBBB-2222;1000\nVLRT-AAAA-1111;1000\n' })
      .expect(200);
    expect(uploaded.body).toEqual({
      lines: 3,
      added: 2,
      duplicates: 1,
      invalid: 0,
      stock: { available: 2, reserved: 0, sold: 0 },
    });
    const db = h.databases.db('TR');
    const rows = await db.digitalCode.findMany({ orderBy: { createdAt: 'asc' } });
    expect(rows.map((r) => r.codeEnc).join()).not.toContain('VLRT');
    expect(h.app.get(DigitalCrypto).decrypt('TR', `code:${listingId}`, rows[0]!.codeEnc)).toBe(
      'VLRT-AAAA-1111',
    );

    // Aynı kod başka satıcının ilanına da yüklenemez (benzersiz kör dizin).
    const other = await withPhone(h, TR, 'baska@example.com', '+905321234568');
    const otherListing = await epinListing(other);
    await http()
      .post(`/v1/me/listings/${otherListing}/codes`)
      .set(bearer(other))
      .send({ text: 'VLRT-BBBB-2222\nVLRT-CCCC-3333' })
      .expect(200)
      .expect((r) => expect(r.body).toMatchObject({ added: 1, duplicates: 1 }));

    // Başkasının ilanı görünmez; telefonu doğrulanmamış kullanıcı yükleyemez.
    await http().get(codes).set(bearer(other)).expect(404);
    const plain = await signedUp(h, TR, 'yeni@example.com');
    await http().post(codes).set(bearer(plain)).send({ text: 'X-1234' }).expect(403);

    const list = await http().get(codes).set(bearer(owner)).expect(200);
    expect(list.body.items).toHaveLength(2);
    expect(JSON.stringify(list.body)).not.toContain('VLRT');
    await http()
      .delete(`${codes}/${list.body.items[0].id as string}`)
      .set(bearer(owner))
      .expect(200, { available: 1, reserved: 0, sold: 0 });
  });

  it('elle teslimli ilana kod yüklenmez; dil mesajı', async () => {
    const owner = await withPhone(h, TR, 'elle@example.com', '+905321234569');
    const listingId = await epinListing(owner, 'manual');
    const res = await http()
      .post(`/v1/me/listings/${listingId}/codes`)
      .set(bearer(owner))
      .set('Accept-Language', 'tr')
      .send({ text: 'X-1234' })
      .expect(409);
    expect(res.body.code).toBe('digital.errors.notInstant');
    expect(res.body.message).toContain('anında');
  });
});
