import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { VideoProcessor } from '../src/listing-videos/video-processor.service.js';
import { VideoTranscoder } from '../src/listing-videos/video-transcoder.js';
import { staffSession, withPhone } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';
import { FakeTranscoder, MP4 } from './video-helpers.js';

/** İlan videosu (rakip 3b, ADR-0123): yükleme, onay ve görünürlük gerçek veritabanında. */
const TR = 'tr.localhost';
let h: Harness;
const http = () => request(h.app.getHttpServer());
const bearer = (token: string) => ({ Authorization: `Bearer ${token}`, Host: TR });
const db = () => h.databases.db('TR');

beforeAll(async () => {
  h = await createHarness();
  await h.app.get(CatalogSeeder).seed('TR');
  const fake = new FakeTranscoder();
  const transcoder = h.app.get(VideoTranscoder);
  vi.spyOn(transcoder, 'run').mockImplementation(fake.run.bind(fake));
  vi.spyOn(transcoder, 'readFrame').mockImplementation(fake.readFrame.bind(fake));
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
});

async function upload(auth: Record<string, string>, listingId: string): Promise<string> {
  const path = `/v1/me/listings/${listingId}/video`;
  const ticket = await http()
    .post(`${path}/upload-url`)
    .set(auth)
    .send({ contentType: 'video/mp4', size: MP4.length })
    .expect(200);
  h.storage.upload(ticket.body.key, MP4, 'video/mp4');
  const registered = await http().post(path).set(auth).send({ key: ticket.body.key }).expect(202);
  expect(registered.body.video.status).toBe('PROCESSING');
  return registered.body.video.id as string;
}

it('video onaylanınca ilanda ve kartta görünür; kaldırılınca kaybolur', async () => {
  const seller = await withPhone(h, TR, 'satici@example.com', '+905321234567');
  const me = bearer(seller.accessToken);
  const created = await http()
    .post('/v1/me/listings')
    .set(me)
    .send({ categoryId: stableId('category:vehicles.cars'), title: 'Temiz Renault Clio' })
    .expect(201);
  const id = created.body.id as string;
  const videoId = await upload(me, id);
  expect(await h.app.get(VideoProcessor).process('TR', videoId)).toBe('review');
  await http()
    .post(`/v1/me/listings/${id}/video/upload-url`)
    .set(me)
    .send({ contentType: 'video/mp4', size: 10 })
    .expect(409);

  const mod = bearer(await staffSession(h, 'mod@example.com', ['MODERATOR'], ['TR']));
  const queue = () => http().get('/v1/admin/tr/listing-videos').set(mod).expect(200);
  await http().get('/v1/admin/tr/listing-videos').set(me).expect(403);
  // Taslağın videosu, ilan yayına gönderilene kadar kuyrukta görünmez.
  expect((await queue()).body.items).toEqual([]);
  await db().listing.update({
    where: { id },
    data: { status: 'ACTIVE', publishedAt: new Date() },
  });
  expect((await queue()).body.items).toMatchObject([
    { listing: { id, status: 'ACTIVE' }, video: { id: videoId, status: 'PENDING_REVIEW' } },
  ]);
  const publicVideo = async () =>
    (await http().get(`/v1/listings/${id}`).set('Host', TR).expect(200)).body.video;
  expect(await publicVideo()).toBeNull();

  await db().searchOutbox.deleteMany();
  await http().post(`/v1/admin/tr/listing-videos/${videoId}/approve`).set(mod).expect(204);
  expect(await publicVideo()).toMatchObject({
    url: `http://media.test/public/listings/tr/${id}/${videoId}-video.mp4`,
    width: 1280,
    height: 720,
    durationMs: 12_400,
  });
  // Onay ilanı yeniden dizine alır (karttaki rozet).
  expect(await db().searchOutbox.count({ where: { entityId: id } })).toBeGreaterThan(0);
  const cards = await http()
    .get(`/v1/users/${seller.user.id}/listings`)
    .set('Host', TR)
    .expect(200);
  expect(cards.body.items[0]).toMatchObject({ id, hasVideo: true });

  await http().delete(`/v1/me/listings/${id}/video`).set(me).expect(204);
  expect(await publicVideo()).toBeNull();
  expect(await db().listingVideo.count()).toBe(0);
  expect([...h.storage.objects.keys()].filter((key) => key.includes(videoId))).toEqual([]);
});

it('reddedilen videonun nedeni satıcıya görünür; hesabın yabancısı göremez', async () => {
  const seller = await withPhone(h, TR, 'satici@example.com', '+905321234567');
  const other = await withPhone(h, TR, 'baska@example.com', '+905321234568');
  const me = bearer(seller.accessToken);
  const created = await http()
    .post('/v1/me/listings')
    .set(me)
    .send({ categoryId: stableId('category:vehicles.cars'), title: 'Temiz Renault Clio' })
    .expect(201);
  const id = created.body.id as string;
  const videoId = await upload(me, id);
  await h.app.get(VideoProcessor).process('TR', videoId);
  const mod = bearer(await staffSession(h, 'mod@example.com', ['MODERATOR'], ['TR']));
  await http()
    .post(`/v1/admin/tr/listing-videos/${videoId}/reject`)
    .set(mod)
    .send({ code: 'OTHER', note: 'Görüntü karanlık' })
    .expect(204);
  const own = await http().get(`/v1/me/listings/${id}`).set(me).expect(200);
  expect(own.body.video).toMatchObject({
    status: 'REJECTED',
    rejectCode: 'OTHER',
    rejectNote: 'Görüntü karanlık',
    media: null,
  });
  await http().get(`/v1/me/listings/${id}/video`).set(bearer(other.accessToken)).expect(404);
  // Reddedilen videonun yerine yenisi yüklenir.
  expect(await upload(me, id)).not.toBe(videoId);
  await http().delete(`/v1/me/listings/${id}`).set(me).expect(204);
  expect(await db().listingVideo.count()).toBe(0);
});
