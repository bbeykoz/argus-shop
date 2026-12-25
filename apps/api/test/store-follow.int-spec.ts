import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { StoreFollowDigestService } from '../src/stores/store-follow-digest.service.js';
import { withPhone, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Giydirme d1 (ADR-0099): mağaza takibi. Takip ve bırakma idempotent; kendi mağazası takip
 * edilemez; aboneliği biten mağaza 404. Takip edilen mağazaların yeni ilanları kullanıcı başına
 * tek günlük özetle bildirilir ve aynı ilanlar ikinci kez bildirilmez.
 */
const TR = 'tr.localhost';
const SHOES = stableId('category:fashion.shoes.women.sneakers');
const DAY = 86_400_000;

let h: Harness;
const db = () => h.databases.db('TR');
const http = () => request(h.app.getHttpServer());
const bearer = (session: Session) => ({ Authorization: `Bearer ${session.accessToken}` });
const uuidOf = (session: Session) => session.user.id.replace(/^[a-z]{2}_/, '');

beforeAll(async () => {
  h = await createHarness({ LISTING_REVIEW_MODE: 'auto', OCR_ENABLED: 'false' });
  await h.app.get(CatalogSeeder).seed('TR');
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
});

/** Etkin abonelikli mağaza (vitrin + plan doğrudan veritabanında). */
async function store(slug: string, name: string, phone: string, endsIn = 30 * DAY) {
  const session = await withPhone(h, TR, `${slug}@example.com`, phone);
  const id = uuidOf(session);
  await db().store.create({ data: { userId: id, slug, name } });
  await db().storeSubscription.create({
    data: {
      userId: id,
      plan: 'gallery',
      startsAt: new Date(Date.now() - DAY),
      endsAt: new Date(Date.now() + endsIn),
      renewMonths: 1,
    },
  });
  return { session, id };
}

async function listing(sellerId: string, title: string, publishedAt: Date) {
  await db().listing.create({
    data: {
      sellerId,
      categoryId: SHOES,
      title,
      description: 'Açıklama metni en az birkaç kelime içerir.',
      originalLocale: 'tr',
      currency: 'TRY',
      priceMinor: 1_500_00n,
      status: 'ACTIVE',
      publishedAt,
      expiresAt: new Date(publishedAt.getTime() + 30 * DAY),
      attributes: {},
    },
  });
}

const follow = (session: Session, slug: string, status: number) =>
  http().put(`/v1/stores/${slug}/follow`).set('Host', TR).set(bearer(session)).expect(status);
const unfollow = (session: Session, slug: string, status: number) =>
  http().delete(`/v1/stores/${slug}/follow`).set('Host', TR).set(bearer(session)).expect(status);
const following = async (session: Session, slug: string) =>
  (await http().get(`/v1/stores/${slug}/follow`).set('Host', TR).set(bearer(session)).expect(200))
    .body.following as boolean;
const followers = async (slug: string) =>
  (await http().get(`/v1/stores/${slug}`).set('Host', TR).expect(200)).body.followers as number;

describe('mağaza takibi', () => {
  it('takip ve bırakma idempotent; takipçi sayısı ve takip listesi güncel', async () => {
    await store('yildiz-ayakkabi', 'Yıldız Ayakkabı', '+905301110001');
    const buyer = await withPhone(h, TR, 'alici@example.com', '+905301110002');

    expect(await following(buyer, 'yildiz-ayakkabi')).toBe(false);
    await follow(buyer, 'yildiz-ayakkabi', 204);
    await follow(buyer, 'yildiz-ayakkabi', 204);
    expect(await following(buyer, 'yildiz-ayakkabi')).toBe(true);
    expect(await followers('yildiz-ayakkabi')).toBe(1);
    const mine = await http()
      .get('/v1/me/followed-stores')
      .set('Host', TR)
      .set(bearer(buyer))
      .expect(200);
    expect(mine.body.items).toEqual([
      expect.objectContaining({ slug: 'yildiz-ayakkabi', name: 'Yıldız Ayakkabı', active: true }),
    ]);

    // Aboneliği biten mağaza listede kalır ama kapalı görünür; takip bırakılabilir.
    await db().storeSubscription.updateMany({ data: { endsAt: new Date(Date.now() - DAY) } });
    const lapsed = await http()
      .get('/v1/me/followed-stores')
      .set('Host', TR)
      .set(bearer(buyer))
      .expect(200);
    expect(lapsed.body.items).toEqual([
      expect.objectContaining({ slug: 'yildiz-ayakkabi', active: false }),
    ]);
    await db().storeSubscription.updateMany({ data: { endsAt: new Date(Date.now() + DAY) } });

    await unfollow(buyer, 'yildiz-ayakkabi', 204);
    await unfollow(buyer, 'yildiz-ayakkabi', 204);
    expect(await following(buyer, 'yildiz-ayakkabi')).toBe(false);
    expect(await followers('yildiz-ayakkabi')).toBe(0);
  });

  it('kendi mağazası 400; aboneliği biten ya da olmayan mağaza 404; girişsiz 401', async () => {
    const owner = await store('kendi-magazam', 'Kendi Mağazam', '+905301110003');
    await store('bitmis-magaza', 'Bitmiş Mağaza', '+905301110004', -DAY);
    const buyer = await withPhone(h, TR, 'alici2@example.com', '+905301110005');

    const own = await follow(owner.session, 'kendi-magazam', 400);
    expect(own.body.code).toBe('profile.errors.storeOwnFollow');
    await follow(buyer, 'bitmis-magaza', 404);
    await follow(buyer, 'olmayan-magaza', 404);
    await http().put('/v1/stores/kendi-magazam/follow').set('Host', TR).expect(401);
  });

  it('günlük özet: takipten sonraki yeni ilanlar tek bildirimde, ikinci çalışmada yok', async () => {
    const shop = await store('kosu-dunyasi', 'Koşu Dünyası', '+905301110006');
    const other = await store('sessiz-magaza', 'Sessiz Mağaza', '+905301110007');
    const buyer = await withPhone(h, TR, 'alici3@example.com', '+905301110008');
    await listing(shop.id, 'Eski ilan', new Date(Date.now() - 2 * DAY));
    await follow(buyer, 'kosu-dunyasi', 204);
    await follow(buyer, 'sessiz-magaza', 204);
    const now = new Date(Date.now() + 60_000);
    await listing(shop.id, 'Yeni koşu ayakkabısı', new Date(now.getTime() - 30_000));
    await listing(shop.id, 'Yeni spor ayakkabı', new Date(now.getTime() - 20_000));
    await listing(other.id, 'Gelecekte', new Date(now.getTime() + DAY));

    const digest = h.app.get(StoreFollowDigestService);
    expect(await digest.digest('TR', now)).toBe(1);
    const rows = await db().notification.findMany({
      where: { userId: uuidOf(buyer), type: 'storeNewListings' },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.data).toMatchObject({
      count: 1,
      stores: [{ slug: 'kosu-dunyasi', name: 'Koşu Dünyası', count: 2 }],
    });

    expect(await digest.digest('TR', new Date(now.getTime() + 1000))).toBe(0);
  });

  it('özet aboneliği biten mağazayı atlar', async () => {
    const shop = await store('kapanan-magaza', 'Kapanan Mağaza', '+905301110009');
    const buyer = await withPhone(h, TR, 'alici4@example.com', '+905301110010');
    await follow(buyer, 'kapanan-magaza', 204);
    const now = new Date(Date.now() + 60_000);
    await listing(shop.id, 'Son ilan', new Date(now.getTime() - 30_000));
    await db().storeSubscription.updateMany({
      where: { userId: shop.id },
      data: { endsAt: new Date(now.getTime() - 1000) },
    });

    expect(await h.app.get(StoreFollowDigestService).digest('TR', now)).toBe(0);
  });
});
