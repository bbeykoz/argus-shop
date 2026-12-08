import type { z } from 'zod';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { authFor, meta } from '../../test/kyc-helpers.js';
import { KYC_LEVEL } from '../kyc/require-kyc.guard.js';
import { STAFF_ROLE } from '../staff/staff.guard.js';
import { IS_PUBLIC } from '../auth/decorators.js';
import { ListingsModerationController } from './listings-moderation.controller.js';
import {
  MyListingsController,
  PublicListingsController,
  SellerListingsController,
} from './listings.controller.js';
import {
  browseQuerySchema,
  listingCreateSchema,
  listingUpdateSchema,
  photoOrderSchema,
  photoRegisterSchema,
  photoUploadSchema,
  rejectSchema,
} from './listings.schemas.js';
import type { ListingPhotosService } from './listing-photos.service.js';
import type { ListingsService } from './listings.service.js';

const ID = '0193a5b2-7c1e-7f00-8a00-000000000001';
const user = authFor('TR');
const ctx = { market: 'TR', locale: 'bg' } as const;

function service() {
  return {
    publicView: vi.fn(async () => ({})),
    browse: vi.fn(async () => ({ items: [], nextCursor: null })),
    similar: vi.fn(async () => []),
    bySeller: vi.fn(async () => ({ items: [], nextCursor: null })),
    mine: vi.fn(async () => ({ items: [], nextCursor: null })),
    counts: vi.fn(async () => ({})),
    create: vi.fn(async () => ({ id: ID })),
    ownView: vi.fn(async () => ({})),
    update: vi.fn(async () => ({ status: 'DRAFT' })),
    remove: vi.fn(async () => undefined),
    transition: vi.fn(async () => ({ status: 'ACTIVE' })),
    reviewQueue: vi.fn(async () => ({ items: [], nextCursor: null })),
    approve: vi.fn(async () => undefined),
    reject: vi.fn(async () => undefined),
    moderationView: vi.fn(async () => ({})),
  };
}

describe('ilan uçları', () => {
  it('herkese açık görünüm bulunulan marketten okunur', async () => {
    const s = service();
    await new PublicListingsController(s as unknown as ListingsService).view(ctx, ID);
    expect(s.publicView).toHaveBeenCalledWith('TR', 'bg', ID);
    expect(Reflect.getMetadata(IS_PUBLIC, PublicListingsController)).toBe(true);
  });

  it('herkese açık listeler: sorgu adları servis filtrelerine çevrilir', async () => {
    const s = service();
    const c = new PublicListingsController(s as unknown as ListingsService);
    const query = browseQuerySchema.parse({ category: ID, place: ID, priceMax: '500', cursor: ID });
    expect(query).toEqual({ categoryId: ID, placeId: ID, priceMax: 500, cursor: ID });
    expect(browseQuerySchema.parse({})).toEqual({});
    expect(browseQuerySchema.safeParse({ q: 'x' }).success).toBe(false);
    await c.browse(ctx, query);
    expect(s.browse).toHaveBeenCalledWith('TR', 'bg', query);
    await c.similar(ctx, ID);
    expect(s.similar).toHaveBeenCalledWith('TR', 'bg', ID);
    const seller = new SellerListingsController(s as unknown as ListingsService);
    await seller.list(ctx, 'tr_x', 5);
    expect(s.bySeller).toHaveBeenCalledWith('bg', 'tr_x', undefined);
    expect(Reflect.getMetadata(IS_PUBLIC, SellerListingsController)).toBe(true);
  });

  it('kullanıcı uçları; yayınlama, yenileme ve yeniden yayın KYC 1 ister', async () => {
    const s = service();
    const photos = {
      createUpload: vi.fn(async () => ({})),
      register: vi.fn(async () => ({})),
      reorder: vi.fn(async () => undefined),
      remove: vi.fn(async () => undefined),
    };
    const c = new MyListingsController(
      s as unknown as ListingsService,
      photos as unknown as ListingPhotosService,
    );
    await c.photoUpload(user, ID, { contentType: 'image/png', size: 10 });
    expect(photos.createUpload).toHaveBeenCalledWith(user, ID, 'image/png', 10);
    await c.photoRegister(user, ID, { key: 'k' });
    expect(photos.register).toHaveBeenCalledWith(user, ID, 'k');
    await c.photoOrder(user, ID, { ids: [ID] });
    expect(photos.reorder).toHaveBeenCalledWith(user, ID, [ID]);
    await c.photoRemove(user, ID, 'p');
    expect(photos.remove).toHaveBeenCalledWith(user, ID, 'p');
    await c.mine(user, ctx, 'ACTIVE', 'cur');
    await c.mine(user, ctx, 'nope', ['x']);
    expect(s.mine).toHaveBeenNthCalledWith(1, user, 'bg', 'ACTIVE', 'cur');
    expect(s.mine).toHaveBeenNthCalledWith(2, user, 'bg', undefined, undefined);
    await c.counts(user);
    expect(s.counts).toHaveBeenCalledWith(user);
    await c.create(user, ctx, { categoryId: ID, title: 'Bisiklet' });
    expect(s.create).toHaveBeenCalledWith(user, 'bg', { categoryId: ID, title: 'Bisiklet' });
    await c.own(user, ctx, ID);
    await c.update(user, ID, { title: 'x' });
    await c.remove(user, ID);
    for (const action of ['publish', 'renew', 'activate', 'deactivate', 'sold'] as const) {
      await c[action](user, ID);
      expect(s.transition).toHaveBeenLastCalledWith(user, ID, action);
    }
    const level = (name: keyof MyListingsController) =>
      Reflect.getMetadata(KYC_LEVEL, MyListingsController.prototype[name]) as number | undefined;
    expect([level('publish'), level('renew'), level('activate')]).toEqual([1, 1, 1]);
    expect([level('create'), level('deactivate'), level('sold')]).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('moderasyon uçları MODERATOR ister ve marketi yoldan alır', async () => {
    const s = service();
    const p = { removeByModerator: vi.fn(async () => undefined) };
    const c = new ListingsModerationController(
      s as unknown as ListingsService,
      p as unknown as ListingPhotosService,
    );
    expect(Reflect.getMetadata(STAFF_ROLE, ListingsModerationController)).toBe('MODERATOR');
    await c.queue('bg', 'cur', 'true');
    await c.queue('tr', 5, 'false');
    await c.queue('tr', undefined, 'x');
    expect(s.reviewQueue).toHaveBeenNthCalledWith(1, 'BG', { cursor: 'cur', flagged: true });
    expect(s.reviewQueue).toHaveBeenNthCalledWith(2, 'TR', { cursor: undefined, flagged: false });
    expect(s.reviewQueue).toHaveBeenNthCalledWith(3, 'TR', {
      cursor: undefined,
      flagged: undefined,
    });
    await c.view('bg', ID);
    expect(s.moderationView).toHaveBeenCalledWith('BG', ID);
    await c.approve('bg', ID, user, meta);
    expect(s.approve).toHaveBeenCalledWith('BG', ID, user, meta);
    await c.reject('tr', ID, { code: 'PRICE' }, user, meta);
    expect(s.reject).toHaveBeenCalledWith('TR', ID, { code: 'PRICE' }, user, meta);
    await c.removePhoto('tr', ID, 'p1', user, meta);
    expect(p.removeByModerator).toHaveBeenCalledWith('TR', ID, 'p1', user, meta);
  });
});

describe('ilan şemaları', () => {
  const parse = (schema: z.ZodType, body: unknown) => {
    try {
      new ZodBodyPipe(schema).transform(body);
      return [];
    } catch (error) {
      return (error as { details: { fields: { field: string; code: string }[] } }).details.fields;
    }
  };

  it('taslak için kategori ve başlık zorunlu; bilinmeyen alan reddedilir', () => {
    expect(parse(listingCreateSchema, { categoryId: ID, title: 'Bisiklet' })).toEqual([]);
    expect(parse(listingCreateSchema, { title: 'x', extra: 1 }).map((f) => f.field)).toEqual([
      'categoryId',
      '(body)',
    ]);
  });

  it('alan sınırları', () => {
    const fields = parse(listingUpdateSchema, {
      priceMinor: 1.5,
      delivery: ['PICKUP', 'TELEPORT'],
      attributes: { '1bad': 1 },
      placeId: 'x',
      originalLocale: 'de',
    }).map((f) => f.field);
    expect(fields).toEqual(
      expect.arrayContaining([
        'priceMinor',
        'delivery.1',
        'attributes.1bad',
        'placeId',
        'originalLocale',
      ]),
    );
    expect(parse(listingUpdateSchema, {})).toEqual([{ field: '(body)', code: 'too_small' }]);
    const many = Object.fromEntries(Array.from({ length: 101 }, (_, i) => [`k${i}`, i]));
    expect(parse(listingUpdateSchema, { attributes: many })).toEqual([
      { field: 'attributes', code: 'too_big' },
    ]);
    expect(parse(listingUpdateSchema, { priceMinor: null, placeId: null })).toEqual([]);
    expect(parse(rejectSchema, { code: 'OTHER', note: 'r'.repeat(501) })).toHaveLength(1);
    expect(parse(rejectSchema, { code: 'NOPE' })).toHaveLength(1);
    expect(parse(rejectSchema, { code: 'PRICE' })).toEqual([]);
    expect(parse(photoUploadSchema, { contentType: 'image/heic', size: 1 })).toHaveLength(1);
    expect(parse(photoOrderSchema, { ids: [] })).toHaveLength(1);
    expect(parse(photoRegisterSchema, { key: 'k' })).toEqual([]);
  });
});
