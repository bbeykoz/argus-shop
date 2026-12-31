import { randomUUID } from 'node:crypto';
import { seededCatalog } from '../../test/catalog-helpers.js';
import { stableId } from '../catalog/seed/stable-id.js';
import type { DeliveryStatsService, DeliveryTarget } from '../digital/delivery-stats.service.js';
import type { PlacesService, PlaceRow } from '../places/places.service.js';
import { SearchSourceLoader } from './search-source.js';

const VEHICLES = stableId('category:vehicles');
const CARS = stableId('category:vehicles.cars');
const EPIN = stableId('category:digital.epin');

const place = (id: string, parentId: string | null, lat: number | null): PlaceRow =>
  ({
    id,
    code: id,
    parentId,
    level: parentId ? 2 : 1,
    name: id.toUpperCase(),
    nameLatin: id,
    lat,
    lng: lat,
  }) as PlaceRow;

async function setup() {
  const base = await seededCatalog();
  const db = base.dbs.TR;
  const places = {
    lineage: vi.fn(async (_m: string, id: string) =>
      id === 'kadikoy' ? [place('istanbul', null, 41), place('kadikoy', 'istanbul', null)] : [],
    ),
  };
  const deliveries = {
    forListings: vi.fn(
      async (_market: string, targets: readonly DeliveryTarget[]) =>
        new Map(
          targets.map((t) => [t.id, { instant: t.delivery === 'INSTANT', medianSeconds: 90 }]),
        ),
    ),
  };
  const loader = new SearchSourceLoader(
    base.databases,
    places as unknown as PlacesService,
    deliveries as unknown as DeliveryStatsService,
  );
  const user = async (status = 'ACTIVE', type = 'INDIVIDUAL') =>
    (await db.user.create({ data: { id: randomUUID(), emailHash: randomUUID(), status, type } }))
      .id as string;
  const listing = async (data: Record<string, unknown>) =>
    (
      await db.listing.create({
        data: {
          title: 'İlan',
          description: 'Açıklama',
          originalLocale: 'tr',
          currency: 'TRY',
          status: 'ACTIVE',
          ...data,
        },
      })
    ).id as string;
  return { db, loader, user, listing, places };
}

describe('arama kaynağı', () => {
  it('ilan numarası ve yalnızca dijital ilanda teslim süresi', async () => {
    const { loader, user, listing } = await setup();
    const sellerId = await user();
    const code = await listing({
      sellerId,
      categoryId: EPIN,
      attributes: { deliveryType: 'instant' },
      delivery: ['DIGITAL'],
    });
    const car = await listing({ sellerId, categoryId: CARS });
    const sources = await loader.load('TR', [code, car]);
    expect(sources.get(code)).toMatchObject({
      listing: { number: expect.any(Number) },
      deliveryTime: { instant: true, medianSeconds: 90 },
    });
    expect(sources.get(car)!.deliveryTime).toBeUndefined();
  });

  it('yayındaki ilanın kategori yolu, üç dilde adları, seçenek etiketleri, fotoğraf ve yeri', async () => {
    const { db, loader, user, listing } = await setup();
    const sellerId = await user('ACTIVE', 'BUSINESS');
    const id = await listing({
      sellerId,
      categoryId: CARS,
      attributes: { brand: 'renault', model: 'renault-clio', fuel: 'diesel', year: 2019 },
      placeId: 'kadikoy',
      priceMinor: 100n,
    });
    await db.listingPhoto.create({
      data: { listingId: id, sortOrder: 1, status: 'READY', publicKey: 'public/b' },
    });
    const cover = await db.listingPhoto.create({
      data: { listingId: id, sortOrder: 0, status: 'READY', publicKey: 'public/a' },
    });
    await db.listingPhoto.create({ data: { listingId: id, sortOrder: 2, status: 'PROCESSING' } });
    await db.listingVideo.create({ data: { listingId: id, status: 'READY' } });

    const source = (await loader.load('TR', [id])).get(id)!;
    expect(source.category).toMatchObject({ path: [VEHICLES, CARS], listingType: 'VEHICLE' });
    expect(source.category.names).toEqual(expect.arrayContaining(['Vasıta', 'Otomobil', 'Cars']));
    expect(source.sellerBusiness).toBe(true);
    expect(source.hasVideo).toBe(true);
    expect(source.photos).toEqual({
      count: 2,
      coverKey: 'public/a',
      keys: ['public/a', 'public/b'],
      cover: { id: cover.id, embedding: null },
    });
    const fuel = source.attributes.find((a) => a.key === 'fuel')!;
    expect(fuel.type).toBe('SELECT');
    expect(fuel.labels.get('diesel')).toEqual(expect.arrayContaining(['Dizel', 'Дизел', 'Diesel']));
    expect(source.attributes.find((a) => a.key === 'year')!.labels.size).toBe(0);
    // Konum: merkezi olan en alttaki birim (ilçenin merkezi yok, il kullanılır).
    expect(source.place).toEqual({
      path: ['istanbul', 'kadikoy'],
      names: ['ISTANBUL', 'istanbul', 'KADIKOY', 'kadikoy'],
      location: { lat: 41, lng: 41 },
    });
  });

  it('mağaza: yalnızca etkin abonelikte, en geç bitişle', async () => {
    const { db, loader, user, listing } = await setup();
    const sellerId = await user('ACTIVE', 'BUSINESS');
    const id = await listing({ sellerId, categoryId: CARS });
    expect((await loader.load('TR', [id])).get(id)!.store).toBeNull();
    await db.store.create({ data: { userId: sellerId, slug: 'oto-yildiz', name: 'Oto Yıldız' } });
    const day = 86_400_000;
    const subscription = (plan: string, endsAt: Date, cancelledAt: Date | null = null) =>
      db.storeSubscription.create({
        data: { userId: sellerId, plan, startsAt: new Date(), endsAt, renewMonths: 1, cancelledAt },
      });
    await subscription('gallery', new Date(Date.now() - day));
    expect((await loader.load('TR', [id])).get(id)!.store).toBeNull();
    const later = new Date(Date.now() + 30 * day);
    await subscription('epinDealer', new Date(Date.now() + 10 * day));
    await subscription('realEstateOffice', later);
    await subscription('other', new Date(Date.now() + 60 * day), new Date());
    expect((await loader.load('TR', [id])).get(id)!.store).toEqual({
      slug: 'oto-yildiz',
      name: 'Oto Yıldız',
      until: later,
    });
  });

  it('favori sayısı: ilan başına, favorisi olmayan 0', async () => {
    const { db, loader, user, listing } = await setup();
    const sellerId = await user();
    const liked = await listing({ sellerId, categoryId: CARS });
    const plain = await listing({ sellerId, categoryId: CARS });
    for (const fan of [await user(), await user(), await user()]) {
      await db.favorite.create({ data: { userId: fan, listingId: liked } });
    }
    const sources = await loader.load('TR', [liked, plain]);
    expect(sources.get(liked)!.favoriteCount).toBe(3);
    expect(sources.get(plain)!.favoriteCount).toBe(0);
  });

  it('beden ve renkler: yalnızca stokta olan değerler; seçeneksiz ilanda alan yok (ADR-0138)', async () => {
    const { db, loader, user, listing } = await setup();
    const sellerId = await user();
    const SHOES = stableId('category:fashion.shoes.women.sneakers');
    const base = { sellerId, categoryId: SHOES, attributes: { size: '38' } };
    const plain = await listing(base);
    const optioned = await listing({ ...base, hasVariants: true });
    const rows = [
      ['38', 'black', 0],
      ['39', 'black', 2],
      ['39', 'white', 1],
    ] as const;
    for (const [sortOrder, [size, color, stock]] of rows.entries()) {
      await db.listingVariant.create({
        data: { listingId: optioned, size, color, stock, sortOrder },
      });
    }
    const sources = await loader.load('TR', [plain, optioned]);
    expect(sources.get(plain)!.variants).toBeUndefined();
    expect(sources.get(optioned)!.variants).toEqual({ size: ['39'], color: ['black', 'white'] });
  });

  it('tatildeki satıcının ilanı null; anında teslimli kod ve dönen satıcı kalır (ADR-0136)', async () => {
    const { db, loader, user, listing } = await setup();
    const away = await user();
    const back = await user();
    const at = (ms: number) => ({ awayUntil: new Date(Date.now() + ms) });
    await db.user.update({ where: { id: away }, data: at(86_400_000) });
    await db.user.update({ where: { id: back }, data: at(-1) });
    const car = await listing({ sellerId: away, categoryId: CARS });
    const manual = await listing({
      sellerId: away,
      categoryId: EPIN,
      attributes: { deliveryType: 'manual' },
    });
    const instant = await listing({
      sellerId: away,
      categoryId: EPIN,
      attributes: { deliveryType: 'instant' },
    });
    const returned = await listing({ sellerId: back, categoryId: CARS });
    const sources = await loader.load('TR', [car, manual, instant, returned]);
    expect(sources.get(car)).toBeNull();
    expect(sources.get(manual)).toBeNull();
    expect(sources.get(instant)).not.toBeNull();
    expect(sources.get(returned)).not.toBeNull();
  });

  it('herkese açık olmayan ilan null: yayında değil, satıcı askıda, kategori kapalı', async () => {
    const { db, loader, user, listing } = await setup();
    const active = await user();
    const suspended = await user('SUSPENDED');
    const draft = await listing({ sellerId: active, categoryId: EPIN, status: 'DRAFT' });
    const hidden = await listing({ sellerId: suspended, categoryId: EPIN });
    const disabled = await listing({ sellerId: active, categoryId: CARS });
    const restricted = await listing({ sellerId: await user('RESTRICTED'), categoryId: EPIN });
    await db.category.update({ where: { id: VEHICLES }, data: { enabled: false } });

    const sources = await loader.load('TR', [draft, hidden, disabled, restricted, 'missing']);
    expect(sources.get(draft)).toBeNull();
    expect(sources.get(hidden)).toBeNull();
    expect(sources.get(disabled)).toBeNull();
    expect(sources.get('missing')).toBeNull();
    expect(sources.get(restricted)).toMatchObject({
      place: null,
      photos: { count: 0, coverKey: null },
    });
    expect(await loader.load('TR', [])).toEqual(new Map());
    expect((await loader.load('TR', [draft, hidden])).size).toBe(2);
  });

  it('silinmiş (arşivlenmiş) kategori veya bilinmeyen kategori: null', async () => {
    const { db, loader, user, listing } = await setup();
    const sellerId = await user();
    const archived = await listing({ sellerId, categoryId: EPIN });
    const orphan = await listing({ sellerId, categoryId: 'unknown-category' });
    await db.category.update({ where: { id: EPIN }, data: { archivedAt: new Date() } });
    const sources = await loader.load('TR', [archived, orphan]);
    expect(sources.get(archived)).toBeNull();
    expect(sources.get(orphan)).toBeNull();
  });
});
