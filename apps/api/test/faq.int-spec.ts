import request from 'supertest';
import { staffSession } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/** Panelden yönetilen sık sorulan sorular (ADR-0153). */
const TR = 'tr.localhost';

let h: Harness;
const http = () => request(h.app.getHttpServer());
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
});

describe('sık sorulan sorular', () => {
  const selling = async (lang = 'tr') => {
    const { body } = await http().get('/v1/faq').set('Host', TR).query({ lang }).expect(200);
    return body.groups.find((group: { id: string }) => group.id === 'selling').items as {
      id: string;
      question: string;
      answer: string;
    }[];
  };

  it('yönetici ekler, değiştirir, sıralar, siler; site güncel listeyi görür', async () => {
    const staff = bearer(await staffSession(h, 'admin@example.com', ['ADMIN'], ['TR']));
    const base = '/v1/admin/tr/faq';
    const item = {
      topic: 'selling',
      hidden: false,
      texts: [
        {
          locale: 'tr',
          question: 'Fatura kesiyor musunuz?',
          answer: 'Kesinti {commission}, fatura e-postayla gelir.',
        },
      ],
    };
    const { body } = await http().post(`${base}/items`).set(staff).send(item).expect(201);
    expect((await selling()).at(-1)).toMatchObject({
      id: body.ref,
      question: item.texts[0]!.question,
    });
    expect((await selling()).at(-1)?.answer).toMatch(/^Kesinti %\d/);

    await http()
      .put(`${base}/items/store`)
      .set(staff)
      .send({ topic: 'selling', hidden: true, texts: [] })
      .expect(200);
    await http()
      .put(`${base}/order`)
      .set(staff)
      .send({ topic: 'selling', refs: [body.ref, 'payout', 'commission', 'listingFee', 'store'] })
      .expect(204);
    expect((await selling('en')).map((entry) => entry.id)).toEqual([
      body.ref,
      'payout',
      'commission',
      'listingFee',
    ]);

    await http().delete(`${base}/items/${body.ref}`).set(staff).expect(204);
    await http().delete(`${base}/items/store`).set(staff).expect(204);
    expect((await selling()).map((entry) => entry.id)).toContain('store');
    const audit = await h.databases.db('TR').auditLog.count({ where: { action: 'faq.changed' } });
    expect(audit).toBe(5);
  });

  it('yalnızca yönetici görür ve değiştirir', async () => {
    await http().get('/v1/admin/tr/faq').expect(401);
    const moderator = await staffSession(h, 'mod@example.com', ['MODERATOR'], ['TR']);
    await http().get('/v1/admin/tr/faq').set(bearer(moderator)).expect(403);
  });
});
