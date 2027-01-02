import { getMarketConfig } from '@argus/config';
import { seededCatalog } from '../../test/catalog-helpers.js';
import { OTHER_ID, USER_ID, authFor, meta, rejection } from '../../test/kyc-helpers.js';
import type { SeedCategory } from '../catalog/seed/catalog.data.js';
import type { DeliveryStatsService } from '../digital/delivery-stats.service.js';
import { testEnv } from '../test-env.js';
import { PlacesService, placeId } from '../places/places.service.js';
import type { UsersService } from '../users/users.service.js';
import type { RiskService } from '../risk/risk.service.js';
import sharp from 'sharp';
import { PAGE_SIZE, ListingsService } from './listings.service.js';
import type { StorageService } from '../storage/storage.service.js';
import { fakeOcr, moderationParts } from '../../test/moderation-helpers.js';

const t = (tr: string, bg: string, en: string) => ({ tr, bg, en });
const TREE: SeedCategory[] = [
  {
    key: 'goods',
    name: t('Eşya', 'Стоки', 'Goods'),
    listingType: 'PHYSICAL',
    children: [
      {
        key: 'goods.bike',
        name: t('Bisiklet', 'Велосипеди', 'Bicycles'),
        attributes: [
          {
            key: 'brand',
            type: 'SELECT',
            name: t('Marka', 'Марка', 'Brand'),
            required: true,
            options: [
              { value: 'trek', label: t('Trek', 'Trek', 'Trek') },
              { value: 'giant', label: t('Giant', 'Giant', 'Giant') },
            ],
          },
          { key: 'size', type: 'NUMBER', name: t('Boy', 'Размер', 'Size'), min: 10, max: 30 },
          { key: 'model', type: 'TEXT', name: t('Model', 'Модел', 'Model'), maxLength: 60 },
        ],
      },
      { key: 'goods.other', name: t('Diğer', 'Други', 'Other') },
    ],
  },
  { key: 'epin', name: t('E-pin', 'Е-пин', 'E-pin'), listingType: 'DIGITAL' },
  { key: 'jobs', name: t('İş', 'Работа', 'Jobs'), listingType: 'JOB' },
];

const ME = authFor('TR');
const OTHER = { ...ME, userId: OTHER_ID };
const STAFF = { ...authFor('BG'), userId: OTHER_ID };
const DAY = 86_400_000;
const rules = getMarketConfig('TR').listing;
const PROVINCE = placeId('TR', '34');
const DISTRICT = placeId('TR', '34-kadikoy');

/** `market`: ortam değişkeni yok, market ayarı geçerli. */
async function setup(mode: 'manual' | 'auto' | 'market' = 'manual') {
  const base = await seededCatalog(TREE);
  const { dbs, databases, catalog, audit } = base;
  await dbs.TR.place.createMany({
    data: [
      {
        id: PROVINCE,
        code: '34',
        parentId: null,
        level: 1,
        name: 'İstanbul',
        nameLatin: 'Istanbul',
        lat: 41.01,
        lng: 28.97,
      },
      {
        id: DISTRICT,
        code: '34-kadikoy',
        parentId: PROVINCE,
        level: 2,
        name: 'Kadıköy',
        nameLatin: 'Kadikoy',
      },
    ],
  });
  for (const id of [USER_ID, OTHER_ID]) {
    await dbs.TR.user.create({ data: { id, emailHash: `h:${id}` } });
  }
  const users = { publicProfile: vi.fn(async (id: string) => ({ id, displayName: 'Ali' })) };
  const storage = {
    publicUrl: (key: string) => `http://media.test/${key}`,
    delete: vi.fn(async () => undefined),
    get: vi.fn(async () =>
      sharp({ create: { width: 1600, height: 1200, channels: 3, background: '#468' } })
        .webp()
        .toBuffer(),
    ),
  };
  const parts = await moderationParts(
    databases,
    catalog,
    audit,
    testEnv({ LISTING_REVIEW_MODE: mode === 'market' ? undefined : mode }),
    storage as unknown as StorageService,
    { ocr: fakeOcr() },
  );
  const service = new ListingsService(
    databases,
    catalog,
    new PlacesService(databases),
    users as unknown as UsersService,
    audit,
    storage as unknown as StorageService,
    parts.processor,
    parts.moderation,
    {} as RiskService,
    { forListings: async () => new Map() } as unknown as DeliveryStatsService,
  );
  const category = async (key: string) =>
    ((await dbs.TR.category.findUnique({ where: { key } })) as { id: string }).id;
  const bike = await category('goods.bike');
  const complete = {
    categoryId: bike,
    title: 'Trek dağ bisikleti, az kullanılmış',
    description: 'Bakımları yapıldı, lastikler yeni. Kadıköy içinde elden teslim.',
    attributes: { brand: 'trek', size: 18 },
    priceMinor: 1_250_000,
    delivery: ['PICKUP' as const],
    placeId: DISTRICT,
  };
  const listing = async (id: string) =>
    (await dbs.TR.listing.findUnique({ where: { id } })) as Record<string, unknown>;
  /** İşlenmiş (veya verilen durumda) fotoğraf ekler. */
  const photo = async (listingId: string, sortOrder = 0, status = 'READY') =>
    (await dbs.TR.listingPhoto.create({
      data: {
        listingId,
        sortOrder,
        status,
        publicKey: status === 'READY' ? `public/listings/tr/${listingId}/p${sortOrder}` : null,
        uploadKey: status === 'READY' ? null : `uploads/listings/tr/${listingId}/u${sortOrder}`,
        width: status === 'READY' ? 1600 : null,
        height: status === 'READY' ? 1200 : null,
      },
    })) as { id: string };
  /** Taslak oluşturur, fotoğraf ekler ve yayınlar (manuel modda incelemeye düşer). */
  const published = async () => {
    const { id } = await service.create(ME, 'tr', complete);
    await photo(id);
    await service.transition(ME, id, 'publish');
    return id;
  };
  return {
    ...base,
    service,
    users,
    storage,
    parts,
    category,
    bike,
    complete,
    listing,
    photo,
    published,
  };
}

const shift = async (
  table: { update: (args: { where: { id: string }; data: Record<string, unknown> }) => unknown },
  id: string,
  data: Record<string, unknown>,
) => table.update({ where: { id }, data });

describe('ListingsService: taslak', () => {
  it('taslağı normalleştirip market para birimiyle kaydeder', async () => {
    const { service, bike, listing, dbs } = await setup();
    const { id } = await service.create(ME, 'bg', {
      categoryId: bike,
      title: '  Bisiklet‮  satılık ',
      attributes: { brand: 'trek' },
      neighborhood: '  ',
    });
    expect(await listing(id)).toMatchObject({
      status: 'DRAFT',
      title: 'Bisiklet satılık',
      description: '',
      originalLocale: 'bg',
      currency: 'TRY',
      sellerId: USER_ID,
      neighborhood: null,
      attributes: { brand: 'trek' },
    });
    expect(await dbs.TR.listingEvent.findMany()).toMatchObject([
      { listingId: id, fromStatus: null, toStatus: 'DRAFT', actorId: USER_ID },
    ]);

    // Mağaza adına çalışan: ilan sahibin, olayda çalışan (ADR-0058).
    const { id: second } = await service.create({ ...ME, actorId: OTHER_ID }, 'tr', {
      categoryId: bike,
      title: 'Bisiklet ikinci',
    });
    expect(await listing(second)).toMatchObject({ sellerId: USER_ID });
    expect(await dbs.TR.listingEvent.findFirst({ where: { listingId: second } })).toMatchObject({
      actorId: OTHER_ID,
    });
  });

  it('taslakta zorunlu alan eksik olabilir; tanımsız alan ve aralık dışı değer reddedilir', async () => {
    const { service, bike } = await setup();
    await expect(
      service.create(ME, 'tr', { categoryId: bike, title: 'Bisiklet' }),
    ).resolves.toEqual({ id: expect.any(String) });
    const error = await rejection(
      service.create(ME, 'tr', { categoryId: bike, title: 'x', attributes: { size: 99 } }),
    );
    expect(error.details.fields).toEqual([expect.objectContaining({ field: 'attributes.size' })]);
  });

  it('boş başlık, fazla fiyat ve olmayan konum', async () => {
    const { service, bike } = await setup();
    const empty = await rejection(service.create(ME, 'tr', { categoryId: bike, title: '‎ ' }));
    expect(empty.details.fields).toEqual([{ field: 'title', code: 'too_small' }]);
    const long = await rejection(
      service.create(ME, 'tr', {
        categoryId: bike,
        title: 'a'.repeat(101),
        description: 'b'.repeat(5001),
        neighborhood: 'c'.repeat(101),
      }),
    );
    expect(long.details.fields?.map((f) => f.field)).toEqual([
      'title',
      'description',
      'neighborhood',
    ]);
    const price = await rejection(
      service.create(ME, 'tr', {
        categoryId: bike,
        title: 'Bisiklet',
        priceMinor: rules.maxPriceMinor + 1,
      }),
    );
    expect(price.key).toBe('listing.errors.priceTooHigh');
    const place = await rejection(
      service.create(ME, 'tr', {
        categoryId: bike,
        title: 'Bisiklet',
        placeId: placeId('TR', '6'),
      }),
    );
    expect(place.key).toBe('listing.errors.placeNotFound');
  });

  it('taslak sayısı market sınırını aşamaz', async () => {
    const { service, bike, dbs } = await setup();
    await dbs.TR.listing.createMany({
      data: Array.from({ length: rules.maxDrafts }, () => ({
        sellerId: USER_ID,
        categoryId: bike,
        title: 'x',
        description: '',
        originalLocale: 'tr',
        currency: 'TRY',
      })),
    });
    const error = await rejection(
      service.create(ME, 'tr', { categoryId: bike, title: 'Bisiklet' }),
    );
    expect(error.key).toBe('listing.errors.tooManyDrafts');
    await expect(
      service.create(OTHER, 'tr', { categoryId: bike, title: 'Bisiklet' }),
    ).resolves.toBeDefined();
  });

  it('kategori değişince eski alan değerleri taşınmaz', async () => {
    const { service, bike, category, listing } = await setup();
    const { id } = await service.create(ME, 'tr', {
      categoryId: bike,
      title: 'Bisiklet',
      attributes: { brand: 'giant' },
    });
    await service.update(ME, id, { categoryId: await category('goods.other') });
    expect((await listing(id)).attributes).toEqual({});
    await service.update(ME, id, { categoryId: bike, attributes: { brand: 'trek' } });
    await service.update(ME, id, { title: 'Bisiklet 2' });
    expect(await listing(id)).toMatchObject({ title: 'Bisiklet 2', attributes: { brand: 'trek' } });
  });

  it('yalnızca taslak silinir; başkasının ilanı ve geçersiz kimlik bulunamaz', async () => {
    const { service, bike, published, listing } = await setup();
    const { id } = await service.create(ME, 'tr', { categoryId: bike, title: 'Bisiklet' });
    expect((await rejection(service.remove(OTHER, id))).key).toBe('listing.errors.notFound');
    expect((await rejection(service.remove(ME, 'abc'))).key).toBe('listing.errors.notFound');
    await service.remove(ME, id);
    expect(await listing(id)).toBeNull();
    const live = await published();
    expect((await rejection(service.remove(ME, live))).key).toBe(
      'listing.errors.invalidTransition',
    );
  });
});

describe('ListingsService: yayınlama ve inceleme', () => {
  it('eksik ilan yayınlanamaz; tüm eksikler tek yanıtta', async () => {
    const { service, bike } = await setup();
    const { id } = await service.create(ME, 'tr', { categoryId: bike, title: 'Bisiklet' });
    const error = await rejection(service.transition(ME, id, 'publish'));
    expect(error.details.fields?.map((f) => f.field)).toEqual([
      'title',
      'description',
      'attributes.brand',
      'delivery',
      'priceMinor',
      'placeId',
      'photos',
    ]);
  });

  it('il düzeyinde konum yetmez, ara kategoride ilan verilmez', async () => {
    const { service, complete, category, photo } = await setup();
    const { id } = await service.create(ME, 'tr', { ...complete, placeId: PROVINCE });
    await photo(id);
    const place = await rejection(service.transition(ME, id, 'publish'));
    expect(place.details.fields).toEqual([{ field: 'placeId', code: 'invalid_type' }]);
    await service.update(ME, id, { categoryId: await category('goods') });
    expect((await rejection(service.transition(ME, id, 'publish'))).key).toBe(
      'listing.errors.categoryNotLeaf',
    );
  });

  it('elle inceleme: yayınla → incelemede → onay; süre onaydan başlar', async () => {
    const { service, published, listing, dbs } = await setup('manual');
    const id = await published();
    expect(await listing(id)).toMatchObject({ status: 'PENDING_REVIEW', publishedAt: null });
    const queue = await service.reviewQueue('TR');
    expect(queue.items.map((i) => i.id)).toEqual([id]);
    expect(queue.items[0]?.category.name).toBe('Bisiklet');

    await service.approve('TR', id, STAFF, meta);
    const row = await listing(id);
    expect(row.status).toBe('ACTIVE');
    expect((row.expiresAt as Date).getTime() - (row.publishedAt as Date).getTime()).toBe(
      rules.durationDays * DAY,
    );
    expect(await dbs.TR.auditLog.findMany({ where: { action: 'listing.approved' } })).toEqual([
      expect.objectContaining({
        action: 'listing.approved',
        actorId: OTHER_ID,
        targetId: id,
        metadata: { actorMarket: 'BG' },
      }),
    ]);
    expect((await rejection(service.approve('TR', id, STAFF, meta))).key).toBe(
      'listing.errors.invalidTransition',
    );
  });

  it('ret: hazır neden ve not; "diğer" nedeninde not zorunlu; düzeltilip yeniden gönderilir', async () => {
    const { service, published, listing, dbs } = await setup('manual');
    const id = await published();
    const noNote = await rejection(
      service.reject('TR', id, { code: 'OTHER', note: ' \u0007 ' }, STAFF, meta),
    );
    expect(noNote.key).toBe('listing.errors.rejectNoteRequired');
    expect(noNote.details.fields).toEqual([{ field: 'note', code: 'too_small' }]);
    await service.reject('TR', id, { code: 'OTHER', note: 'Fotoğraf  yok' }, STAFF, meta);
    expect(await listing(id)).toMatchObject({
      status: 'REJECTED',
      rejectCode: 'OTHER',
      rejectReason: 'Fotoğraf yok',
    });
    expect(await dbs.TR.listingEvent.findFirst({ where: { toStatus: 'REJECTED' } })).toMatchObject({
      reason: 'OTHER: Fotoğraf yok',
      actorId: OTHER_ID,
    });
    expect(
      await dbs.TR.auditLog.findFirst({ where: { action: 'listing.rejected' } }),
    ).toMatchObject({ metadata: { code: 'OTHER', actorMarket: 'BG' } });
    await service.update(ME, id, { description: 'Fotoğraflar eklendi, bakımları yapıldı.' });
    await service.transition(ME, id, 'publish');
    expect(await listing(id)).toMatchObject({
      status: 'PENDING_REVIEW',
      rejectCode: null,
      rejectReason: null,
    });
    const missing = await rejection(
      service.approve('TR', '0193a5b2-7c1e-7f00-8a00-000000000000', STAFF, meta),
    );
    expect(missing.key).toBe('listing.errors.notFound');
  });

  it('otomatik inceleme: yayınla → doğrudan yayında', async () => {
    const { published, listing } = await setup('auto');
    const id = await published();
    expect(await listing(id)).toMatchObject({ status: 'ACTIVE', renewCount: 0 });
    expect((await listing(id)).expiresAt).toBeInstanceOf(Date);
  });

  it('dijital üründe konum, iş ilanında fiyat gerekmez', async () => {
    const { service, category, listing } = await setup('auto');
    const digital = await service.create(ME, 'tr', {
      categoryId: await category('epin'),
      title: 'Steam 100 TL cüzdan kodu',
      description: 'Anında teslim, Türkiye bölgesi için geçerli kod.',
      priceMinor: 10_000,
      delivery: ['DIGITAL'],
      safePayment: true,
    });
    await service.transition(ME, digital.id, 'publish');
    const job = await service.create(ME, 'tr', {
      categoryId: await category('jobs'),
      title: 'Yarı zamanlı kasiyer aranıyor',
      description: 'Kadıköy şubemiz için hafta sonu çalışacak arkadaş arıyoruz.',
      placeId: DISTRICT,
    });
    await service.transition(ME, job.id, 'publish');
    expect((await listing(digital.id)).status).toBe('ACTIVE');
    expect((await listing(job.id)).status).toBe('ACTIVE');
  });

  it('ilanlarım: dijital ilanın teslim türü ve elle teslim stoku', async () => {
    const { service, category, bike, dbs } = await setup('auto');
    const epin = await category('epin');
    const create = (title: string) =>
      service.create(ME, 'tr', { categoryId: epin, title, delivery: ['DIGITAL'] });
    const manual = await create('Elle teslim altın');
    const instant = await create('Anında e-pin');
    await shift(dbs.TR.listing, manual.id, { attributes: { deliveryType: 'manual' }, stock: 7 });
    await shift(dbs.TR.listing, instant.id, { attributes: { deliveryType: 'instant' } });
    const plain = await service.create(ME, 'tr', { categoryId: bike, title: 'Bisiklet' });
    const { items } = await service.mine(ME, 'tr');
    const digital = (id: string) => items.find((i) => i.id === id)?.digital;
    expect(digital(manual.id)).toEqual({ delivery: 'MANUAL', stock: 7 });
    expect(digital(instant.id)).toEqual({ delivery: 'INSTANT', stock: null });
    expect(digital(plain.id)).toBeNull();
    expect((await service.ownView(ME, 'tr', manual.id)).digital).toEqual({
      delivery: 'MANUAL',
      stock: 7,
    });
    expect((await service.ownView(ME, 'tr', plain.id)).digital).toBeNull();
  });
});

describe('ListingsService: yayındaki ilan', () => {
  it('yayınlanmış ilanın fiyatı reddedilmişken de silinemez (fiyat geçmişi kopmaz)', async () => {
    const { service, published, listing, dbs } = await setup('manual');
    const id = await published();
    await service.approve('TR', id, STAFF, meta);
    await dbs.TR.listing.update({ where: { id }, data: { status: 'REJECTED' } });
    const error = await rejection(service.update(ME, id, { priceMinor: null }));
    expect(error.details.fields).toEqual([
      expect.objectContaining({ field: 'priceMinor', code: 'invalid_type' }),
    ]);
    expect((await listing(id)).priceMinor).toBe(1_250_000n);
    await service.update(ME, id, { priceMinor: 2_000_000 });
    expect(await dbs.TR.listingPriceChange.findMany()).toHaveLength(1);
  });

  it('içerik düzenlemesi elle incelemede yeniden onaya düşer, fiyat düşüşü rozet verir', async () => {
    const { service, published, listing, dbs, users } = await setup('manual');
    const id = await published();
    await service.approve('TR', id, STAFF, meta);

    await expect(
      service.update(ME, id, { priceMinor: 1_000_000, negotiable: true }),
    ).resolves.toEqual({ status: 'ACTIVE' });
    expect(await dbs.TR.listingPriceChange.findMany()).toMatchObject([
      { listingId: id, oldPriceMinor: 1_250_000n, newPriceMinor: 1_000_000n },
    ]);
    const view = await service.publicView('TR', 'en', id);
    expect(view).toMatchObject({
      price: { amountMinor: 1_000_000, currency: 'TRY' },
      previousPrice: { amountMinor: 1_250_000, currency: 'TRY' },
      negotiable: true,
      category: { listingType: 'PHYSICAL', path: [{ name: 'Goods' }, { name: 'Bicycles' }] },
      attributes: [
        expect.objectContaining({ key: 'brand', label: 'Trek' }),
        expect.objectContaining({ key: 'size', value: 18 }),
      ],
      location: {
        path: [{ name: 'Istanbul' }, { name: 'Kadikoy' }],
        neighborhood: null,
        approximate: { lat: 41.01, lng: 28.97 },
      },
      seller: { displayName: 'Ali' },
    });
    expect(users.publicProfile).toHaveBeenCalledWith(`tr_${USER_ID}`);
    // Fiyat geçmişi (giydirme b2): ilk fiyat ve her değişiklik, sırayla.
    expect(view.priceHistory).toEqual([
      { at: expect.any(String), amountMinor: 1_250_000 },
      { at: expect.any(String), amountMinor: 1_000_000 },
    ]);
    // Favori sayısı (giydirme c).
    expect(view.favoriteCount).toBe(0);
    await dbs.TR.favorite.create({ data: { userId: USER_ID, listingId: id } });
    expect((await service.publicView('TR', 'en', id)).favoriteCount).toBe(1);

    const invalid = await rejection(service.update(ME, id, { attributes: { size: 18 } }));
    expect(invalid.details.fields).toEqual([
      expect.objectContaining({ field: 'attributes.brand' }),
    ]);
    await expect(service.update(ME, id, { neighborhood: 'Moda' })).resolves.toEqual({
      status: 'PENDING_REVIEW',
    });
    expect((await listing(id)).status).toBe('PENDING_REVIEW');
    expect((await rejection(service.publicView('TR', 'tr', id))).key).toBe(
      'listing.errors.notFound',
    );
  });

  it('otomatik modda içerik düzenlemesi yayında kalır', async () => {
    const { service, published } = await setup('auto');
    const id = await published();
    await expect(
      service.update(ME, id, { title: 'Trek dağ bisikleti, 18 kadro' }),
    ).resolves.toEqual({ status: 'ACTIVE' });
  });

  it('pasife al, yeniden yayına al, satıldı; satılmış ilan düzenlenmez', async () => {
    const { service, published, listing } = await setup('auto');
    const id = await published();
    await service.transition(ME, id, 'deactivate');
    expect((await listing(id)).status).toBe('PASSIVE');
    await service.transition(ME, id, 'activate');
    await service.transition(ME, id, 'sold');
    expect(await listing(id)).toMatchObject({ status: 'SOLD', soldAt: expect.any(Date) });
    expect((await rejection(service.update(ME, id, { title: 'Yeni başlık burada' }))).key).toBe(
      'listing.errors.invalidTransition',
    );
    expect((await rejection(service.transition(ME, id, 'deactivate'))).key).toBe(
      'listing.errors.invalidTransition',
    );
    await expect(service.publicView('TR', 'tr', id)).resolves.toMatchObject({ status: 'SOLD' });
  });

  it('süresi geçmiş pasif ilan yayına alınamaz; tarama süresi dolanları kapatır', async () => {
    const { service, published, listing, dbs } = await setup('auto');
    const a = await published();
    const b = await published();
    await service.transition(ME, b, 'deactivate');
    const past = new Date(Date.now() - DAY);
    await shift(dbs.TR.listing, a, { expiresAt: past });
    await shift(dbs.TR.listing, b, { expiresAt: past });
    expect((await rejection(service.transition(ME, b, 'activate'))).key).toBe(
      'listing.errors.invalidTransition',
    );
    expect(await service.expireDue('TR')).toBe(2);
    expect(await service.expireDue('TR')).toBe(0);
    expect((await listing(a)).status).toBe('EXPIRED');
    expect(await dbs.TR.listingEvent.count({ where: { toStatus: 'EXPIRED' } })).toBe(2);
    expect(await service.expireDue('BG')).toBe(0);
  });

  it('yenileme: erken değil, süresi dolduktan sonra sınırlı gün içinde', async () => {
    const { service, published, listing, dbs } = await setup('auto');
    const id = await published();
    const early = await rejection(service.transition(ME, id, 'renew'));
    expect(early).toMatchObject({ key: 'listing.errors.renewNotYet' });
    expect(early.details.values).toEqual({ days: rules.renewWindowDays });

    await shift(dbs.TR.listing, id, { expiresAt: new Date(Date.now() + DAY) });
    await service.transition(ME, id, 'renew');
    const renewed = await listing(id);
    expect(renewed.renewCount).toBe(1);
    expect((renewed.expiresAt as Date).getTime()).toBeGreaterThan(
      Date.now() + (rules.durationDays - 1) * DAY,
    );

    await shift(dbs.TR.listing, id, {
      status: 'EXPIRED',
      expiresAt: new Date(Date.now() - (rules.expiredRenewDays + 1) * DAY),
    });
    expect((await rejection(service.transition(ME, id, 'renew'))).key).toBe(
      'listing.errors.renewTooLate',
    );
    await shift(dbs.TR.listing, id, { expiresAt: new Date(Date.now() - DAY) });
    await service.transition(ME, id, 'renew');
    expect(await listing(id)).toMatchObject({ status: 'ACTIVE', renewCount: 2 });
  });

  it('eşzamanlı değişiklikte koşullu güncelleme çakışma verir', async () => {
    const { service, bike, dbs } = await setup();
    const { id } = await service.create(ME, 'tr', { categoryId: bike, title: 'Bisiklet' });
    const updateMany = dbs.TR.listing.updateMany;
    dbs.TR.listing.updateMany = async () => ({ count: 0 });
    expect((await rejection(service.update(ME, id, { title: 'Bisiklet 2' }))).key).toBe(
      'listing.errors.invalidTransition',
    );
    expect((await rejection(service.transition(ME, id, 'sold'))).key).toBe(
      'listing.errors.invalidTransition',
    );
    dbs.TR.listing.updateMany = updateMany;
  });
});

describe('ListingsService: okuma', () => {
  it('herkese açık görünüm: taslak ve silinmeyi bekleyen satıcının ilanı görünmez', async () => {
    const { service, bike, published, dbs } = await setup('auto');
    const { id: draft } = await service.create(ME, 'tr', { categoryId: bike, title: 'Bisiklet' });
    expect((await rejection(service.publicView('TR', 'tr', draft))).key).toBe(
      'listing.errors.notFound',
    );
    const id = await published();
    await expect(service.publicView('TR', 'tr', id)).resolves.toMatchObject({ status: 'ACTIVE' });
    await shift(dbs.TR.user, USER_ID, { status: 'PENDING_DELETION' });
    expect((await rejection(service.publicView('TR', 'tr', id))).key).toBe(
      'listing.errors.notFound',
    );
    expect((await rejection(service.publicView('BG', 'tr', id))).key).toBe(
      'listing.errors.notFound',
    );
  });

  it('sahibinin görünümü ham değerleri de verir', async () => {
    const { service, bike } = await setup();
    const { id } = await service.create(ME, 'bg', {
      categoryId: bike,
      title: 'Bisiklet',
      attributes: { brand: 'giant' },
      priceMinor: 500,
      placeId: DISTRICT,
      neighborhood: 'Moda',
    });
    await expect(service.ownView(ME, 'bg', id)).resolves.toMatchObject({
      status: 'DRAFT',
      values: { brand: 'giant' },
      priceMinor: 500,
      placeId: DISTRICT,
      expiresAt: null,
      renewCount: 0,
      location: { path: [{ name: 'İstanbul' }, { name: 'Kadıköy' }], neighborhood: 'Moda' },
      category: { path: [{ name: 'Стоки' }, { name: 'Велосипеди' }] },
    });
    const empty = await service.create(ME, 'tr', { categoryId: bike, title: 'Bisiklet' });
    await expect(service.ownView(ME, 'tr', empty.id)).resolves.toMatchObject({
      priceMinor: null,
      price: null,
      location: null,
    });
    expect((await rejection(service.ownView(OTHER, 'tr', id))).key).toBe('listing.errors.notFound');
  });

  it('ilanlarım: durum süzgeci ve imleçli sayfalama', async () => {
    const { dbs, service, bike, published } = await setup('manual');
    const pending = await published();
    for (let i = 0; i < PAGE_SIZE; i += 1) {
      await service.create(ME, 'tr', { categoryId: bike, title: `Bisiklet ${i}` });
    }
    const first = await service.mine(ME, 'tr');
    expect(first.items).toHaveLength(PAGE_SIZE);
    expect(first.nextCursor).toEqual(expect.any(String));
    const second = await service.mine(ME, 'tr', undefined, first.nextCursor ?? undefined);
    expect(second.items).toHaveLength(1);
    expect(second.nextCursor).toBeNull();
    const filtered = await service.mine(ME, 'tr', 'PENDING_REVIEW', 'not-a-uuid');
    expect(filtered.items.map((i) => i.id)).toEqual([pending]);
    expect(filtered.items[0]).toMatchObject({
      price: { amountMinor: 1_250_000, currency: 'TRY' },
      publishedAt: null,
    });
    expect((await service.mine(OTHER, 'tr')).items).toEqual([]);
    const searched = await service.mine(ME, 'tr', undefined, undefined, 'BISIKLET 1');
    // "1" kelime başı: 1, 10–19.
    expect(searched.items).toHaveLength(11);
    expect(searched.nextCursor).toBeNull();
    dbs.TR.listing.rows.find((row) => row.id === pending)!.number = 10004711;
    const byNumber = await service.mine(ME, 'tr', undefined, undefined, '10004711');
    expect(byNumber.items.map((i) => i.id)).toEqual([pending]);
    expect(await service.counts(ME)).toEqual({ PENDING_REVIEW: 1, DRAFT: PAGE_SIZE });
    expect(await service.counts(OTHER)).toEqual({});
  });
});

describe('ListingsService: fotoğraflar', () => {
  it('yayın için hazır fotoğraf gerekir; işlenmekte olan sayılmaz', async () => {
    const { service, complete, photo } = await setup('auto');
    const { id } = await service.create(ME, 'tr', complete);
    await photo(id, 0, 'PROCESSING');
    const error = await rejection(service.transition(ME, id, 'publish'));
    expect(error.details.fields).toEqual([{ field: 'photos', code: 'too_small' }]);
    await photo(id, 1);
    await expect(service.transition(ME, id, 'publish')).resolves.toEqual({ status: 'ACTIVE' });
  });

  it('görünümler: sıralı hazır fotoğraflar, sahibine durumlar, listede vitrin', async () => {
    const { service, complete, photo } = await setup('auto');
    const { id } = await service.create(ME, 'tr', complete);
    const second = await photo(id, 1);
    const first = await photo(id, 0);
    const failed = await photo(id, 2, 'FAILED');
    await service.transition(ME, id, 'publish');

    const view = await service.publicView('TR', 'tr', id);
    expect(view.photos).toEqual([
      {
        id: first.id,
        thumb: `http://media.test/public/listings/tr/${id}/p0-320.webp`,
        medium: `http://media.test/public/listings/tr/${id}/p0-800.webp`,
        large: `http://media.test/public/listings/tr/${id}/p0-1600.webp`,
        width: 1600,
        height: 1200,
      },
      expect.objectContaining({ id: second.id }),
    ]);
    const own = await service.ownView(ME, 'tr', id);
    expect(own.photos.map((p) => [p.id, p.status])).toEqual([
      [first.id, 'READY'],
      [second.id, 'READY'],
      [failed.id, 'FAILED'],
    ]);
    const { items } = await service.mine(ME, 'tr');
    expect(items[0]?.cover).toBe(`http://media.test/public/listings/tr/${id}/p0-320.webp`);
    const { id: bare } = await service.create(ME, 'tr', {
      categoryId: complete.categoryId,
      title: 'x',
    });
    expect((await service.mine(ME, 'tr')).items.find((i) => i.id === bare)?.cover).toBeNull();
  });

  it('hikâye fotoğrafı: ilk hazır fotoğraftan JPEG; taslakta ve fotoğrafsız ilanda 404', async () => {
    const { service, complete, photo, published, storage, dbs } = await setup('auto');
    const id = await published();
    const jpeg = await service.storyPhoto('TR', id);
    expect([...jpeg.subarray(0, 2)]).toEqual([0xff, 0xd8]);
    expect(storage.get).toHaveBeenCalledWith(
      `public/listings/tr/${id}/p0-1600.webp`,
      expect.any(Number),
    );
    const { id: draft } = await service.create(ME, 'tr', complete);
    await photo(draft, 0);
    await expect(rejection(service.storyPhoto('TR', draft))).resolves.toMatchObject({
      key: 'listing.errors.notFound',
    });
    await dbs.TR.listingPhoto.deleteMany({ where: { listingId: id } });
    await expect(rejection(service.storyPhoto('TR', id))).resolves.toMatchObject({
      key: 'listing.errors.notFound',
    });
  });

  it('taslak silinince fotoğraf dosyaları da silinir', async () => {
    const { service, bike, photo, storage } = await setup();
    const { id } = await service.create(ME, 'tr', { categoryId: bike, title: 'Bisiklet' });
    await photo(id, 0);
    await photo(id, 1, 'PROCESSING');
    await service.remove(ME, id);
    expect(storage.delete.mock.calls.map((c) => (c as unknown as [string])[0]).sort()).toEqual([
      `public/listings/tr/${id}/p0-1600.webp`,
      `public/listings/tr/${id}/p0-320.webp`,
      `public/listings/tr/${id}/p0-800.webp`,
      `uploads/listings/tr/${id}/u1`,
    ]);
  });
});

describe('ListingsService: otomatik moderasyon (ADR-0014)', () => {
  /** Fotoğraflı, tam taslak (yayınlanmamış). */
  const draft = async (
    ctx: Awaited<ReturnType<typeof setup>>,
    extra: Record<string, unknown> = {},
  ) => {
    const { id } = await ctx.service.create(ME, 'tr', { ...ctx.complete, ...extra });
    await ctx.photo(id);
    return id;
  };

  it('inceleme modu market ayarından; ortam değişkeni geçersiz kılar', async () => {
    const ctx = await setup('market');
    expect(ctx.parts.moderation.reviewMode('TR')).toBe(rules.reviewMode);
    expect(ctx.parts.moderation.reviewMode('BG')).toBe(getMarketConfig('BG').listing.reviewMode);
    expect((await setup('manual')).parts.moderation.reviewMode('TR')).toBe('manual');
  });

  it('iletişim bilgisi yayını engeller: alan ve tür belirtilir', async () => {
    const ctx = await setup('auto');
    const id = await draft(ctx, {
      description: 'Bakımlı bisiklet, detay için 0532 123 45 67 numarasını arayın.',
    });
    const error = await rejection(ctx.service.transition(ME, id, 'publish'));
    expect(error.key).toBe('listing.errors.contactInfo');
    expect(error.details.values).toEqual({ kind: 'phone' });
    expect(error.details.fields).toEqual([{ field: 'description', code: 'contact_info' }]);
    expect(await ctx.listing(id)).toMatchObject({ status: 'DRAFT' });
  });

  it('yasaklı ifade engeller; eşleşen ifade söylenmez; metin alanları da taranır', async () => {
    const ctx = await setup('auto');
    const id = await draft(ctx, { attributes: { brand: 'trek', size: 18, model: 'K0kain 3000' } });
    const error = await rejection(ctx.service.transition(ME, id, 'publish'));
    expect(error.key).toBe('listing.errors.prohibited');
    expect(error.details.values).toEqual({ reason: 'DRUGS' });
    expect(error.details.fields).toEqual([{ field: 'attributes.model', code: 'prohibited' }]);
    expect(JSON.stringify(error.details)).not.toMatch(/kokain/i);
  });

  it('şüpheli ifade: ilan işaretlenip incelemeye düşer; kuyrukta önce gelir', async () => {
    const ctx = await setup('auto');
    const clean = await draft(ctx);
    await ctx.service.update(ME, clean, {});
    const flagged = await draft(ctx, { title: 'Trek bisiklet ve boya tabancası' });
    expect(await ctx.service.transition(ME, flagged, 'publish')).toEqual({
      status: 'PENDING_REVIEW',
    });
    expect(await ctx.service.transition(ME, clean, 'publish')).toEqual({ status: 'ACTIVE' });
    expect(await ctx.listing(flagged)).toMatchObject({ openFlags: 1, publishedAt: null });
    expect(await ctx.dbs.TR.listingFlag.findMany({ where: { listingId: flagged } })).toEqual([
      expect.objectContaining({
        source: 'TEXT',
        code: 'WEAPONS',
        field: 'title',
        excerpt: 'trek bisiklet ve boya tabancasi',
        resolvedAt: null,
      }),
    ]);

    // Elle gönderilmiş (işaretsiz) bir ilan da kuyrukta: işaretli olan önce.
    const other = await draft(ctx);
    await shift(ctx.dbs.TR.listing, other, { status: 'PENDING_REVIEW' });
    const queue = await ctx.service.reviewQueue('TR');
    expect(queue.items.map((i) => [i.id, i.openFlags])).toEqual([
      [flagged, 1],
      [other, 0],
    ]);
    expect(queue.items[0]?.flags).toEqual([{ source: 'TEXT', code: 'WEAPONS' }]);
    expect(queue.items[0]?.sellerId).toBe(USER_ID);
    expect((await ctx.service.reviewQueue('TR', { flagged: true })).items).toHaveLength(1);
    expect((await ctx.service.reviewQueue('TR', { flagged: false })).items[0]?.id).toBe(other);
  });

  it('onay işaretleri çözer; onaylanan eşleşme aynı alanda yeniden açılmaz', async () => {
    const ctx = await setup('auto');
    const id = await draft(ctx, { description: 'Replika değil, faturalı orijinal bisiklet.' });
    await ctx.service.transition(ME, id, 'publish');
    await ctx.service.approve('TR', id, STAFF, meta);
    expect(await ctx.listing(id)).toMatchObject({ status: 'ACTIVE', openFlags: 0 });
    expect(await ctx.dbs.TR.listingFlag.findFirst({ where: { listingId: id } })).toMatchObject({
      resolution: 'APPROVED',
      resolvedById: OTHER_ID,
    });

    // Aynı eşleşme kalan düzenleme yayında kalır; yeni şüpheli ifade incelemeye düşürür.
    await ctx.service.update(ME, id, {
      description: 'Replika değil, faturalı orijinal bisiklet. Kask hediye.',
    });
    expect(await ctx.listing(id)).toMatchObject({ status: 'ACTIVE', openFlags: 0 });
    expect(await ctx.service.update(ME, id, { title: 'Trek bisiklet, tabanca hediye' })).toEqual({
      status: 'PENDING_REVIEW',
    });
    expect(await ctx.listing(id)).toMatchObject({ openFlags: 1 });
    // Fiyat değişikliği taranmaz ve incelemeye düşürmez.
    await ctx.service.approve('TR', id, STAFF, meta);
    expect(await ctx.service.update(ME, id, { priceMinor: 1_100_000 })).toEqual({
      status: 'ACTIVE',
    });
  });

  it('yayındaki ilanın düzenlemesi de taranır ve engellenebilir', async () => {
    const ctx = await setup('auto');
    const id = await draft(ctx);
    await ctx.service.transition(ME, id, 'publish');
    const error = await rejection(
      ctx.service.update(ME, id, { neighborhood: 'Moda, www.ucuzbisiklet.com' }),
    );
    expect(error.key).toBe('listing.errors.contactInfo');
    expect(error.details.values).toEqual({ kind: 'link' });
    expect(await ctx.listing(id)).toMatchObject({ status: 'ACTIVE', neighborhood: null });
  });

  it('reddedilen ilan otomatik modda da yeniden incelemeye düşer; ret işaretleri çözer', async () => {
    const ctx = await setup('auto');
    const id = await draft(ctx, { title: 'Trek bisiklet, replika sele' });
    await ctx.service.transition(ME, id, 'publish');
    await ctx.service.reject('TR', id, { code: 'MISLEADING' }, STAFF, meta);
    expect(await ctx.listing(id)).toMatchObject({
      status: 'REJECTED',
      rejectCode: 'MISLEADING',
      rejectReason: null,
      openFlags: 0,
    });
    expect(await ctx.dbs.TR.listingFlag.findFirst({ where: { listingId: id } })).toMatchObject({
      resolution: 'REJECTED',
    });
    await ctx.service.update(ME, id, { title: 'Trek dağ bisikleti, orijinal sele' });
    expect(await ctx.service.transition(ME, id, 'publish')).toEqual({ status: 'PENDING_REVIEW' });
    // Reddedilen eşleşme metinde kalsaydı yeniden açılırdı.
    expect(await ctx.listing(id)).toMatchObject({ openFlags: 0 });
  });

  it('onay, en az fotoğrafın altına inen ilanı kabul etmez', async () => {
    const ctx = await setup('manual');
    const id = await ctx.published();
    await ctx.dbs.TR.listingPhoto.deleteMany({ where: { listingId: id } });
    expect((await rejection(ctx.service.approve('TR', id, STAFF, meta))).key).toBe(
      'listing.errors.photosBelowMinimum',
    );
  });

  it('moderatör görünümü: bütün fotoğraflar, işaretler ve geçmiş', async () => {
    const ctx = await setup('auto');
    const id = await draft(ctx, { title: 'Trek bisiklet ve boya tabancası' });
    await ctx.photo(id, 1, 'FAILED');
    await ctx.service.transition(ME, id, 'publish');
    const view = await ctx.service.moderationView('TR', id);
    expect(view.photos.map((p) => p.status)).toEqual(['READY', 'FAILED']);
    expect(view.flags).toEqual([
      expect.objectContaining({
        source: 'TEXT',
        code: 'WEAPONS',
        field: 'title',
        resolution: null,
      }),
    ]);
    expect(view.events.map((e) => e.toStatus).sort()).toEqual(['DRAFT', 'PENDING_REVIEW']);
    expect(view).toMatchObject({ sellerId: USER_ID, openFlags: 1, rejectCode: null });
  });
});
