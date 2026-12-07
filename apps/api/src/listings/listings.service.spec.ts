import { getMarketConfig } from '@argus/config';
import { seededCatalog } from '../../test/catalog-helpers.js';
import { OTHER_ID, USER_ID, authFor, meta, rejection } from '../../test/kyc-helpers.js';
import type { SeedCategory } from '../catalog/seed/catalog.data.js';
import { testEnv } from '../test-env.js';
import { PlacesService, placeId } from '../places/places.service.js';
import type { UsersService } from '../users/users.service.js';
import { PAGE_SIZE, ListingsService } from './listings.service.js';
import { PhotoProcessor } from './photo-processor.service.js';
import type { StorageService } from '../storage/storage.service.js';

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

async function setup(mode: 'manual' | 'auto' = 'manual') {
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
  };
  const service = new ListingsService(
    databases,
    catalog,
    new PlacesService(databases),
    users as unknown as UsersService,
    audit,
    storage as unknown as StorageService,
    new PhotoProcessor(databases, storage as unknown as StorageService),
    testEnv({ LISTING_REVIEW_MODE: mode }),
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

  it('red gerekçesi zorunlu; reddedilen ilan düzeltilip yeniden gönderilir', async () => {
    const { service, published, listing, dbs } = await setup('manual');
    const id = await published();
    expect((await rejection(service.reject('TR', id, ' \u0007 ', STAFF, meta))).key).toBe(
      'listing.errors.rejectReasonRequired',
    );
    await service.reject('TR', id, 'Fotoğraf  yok', STAFF, meta);
    expect(await listing(id)).toMatchObject({ status: 'REJECTED', rejectReason: 'Fotoğraf yok' });
    expect(await dbs.TR.listingEvent.findFirst({ where: { toStatus: 'REJECTED' } })).toMatchObject({
      reason: 'Fotoğraf yok',
      actorId: OTHER_ID,
    });
    await service.update(ME, id, { description: 'Fotoğraflar eklendi, bakımları yapıldı.' });
    await service.transition(ME, id, 'publish');
    expect(await listing(id)).toMatchObject({ status: 'PENDING_REVIEW', rejectReason: null });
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
});

describe('ListingsService: yayındaki ilan', () => {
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
    const { service, bike, published } = await setup('manual');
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
