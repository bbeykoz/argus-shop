import sharp from 'sharp';
import { describe, expect, it, vi } from 'vitest';
import { seededCatalog } from '../../test/catalog-helpers.js';
import { authFor, meta, rejection, USER_ID } from '../../test/kyc-helpers.js';
import { MemoryStorage } from '../../test/memory-storage.js';
import type { StorageService } from '../storage/storage.service.js';
import { CatalogAdminService } from './catalog-admin.service.js';
import { CatalogImagesService, MAX_CATALOG_IMAGE_BYTES } from './catalog-images.service.js';
import { stableId } from './seed/stable-id.js';

const GAME = stableId('attribute:digital:game');
const VALORANT = stableId(`option:${GAME}:valorant`);
const EPIN = stableId('category:digital.epin');
const actor = authFor('TR');

const picture = (width: number, height: number, format: 'png' | 'jpeg' | 'webp' | 'gif' = 'png') =>
  sharp({ create: { width, height, channels: 3, background: '#3355aa' } })
    .toFormat(format)
    .toBuffer();

async function setup() {
  const ctx = await seededCatalog();
  await ctx.dbs.TR.user.create({ data: { id: USER_ID, staffMarkets: ['TR', 'BG'] } });
  const storage = new MemoryStorage();
  const images = new CatalogImagesService(
    ctx.databases,
    storage as unknown as StorageService,
    ctx.catalog,
    ctx.audit,
  );
  const admin = new CatalogAdminService(
    ctx.databases,
    ctx.catalog,
    ctx.audit,
    storage as unknown as StorageService,
  );
  const upload = async (
    kind: 'options' | 'categories',
    id: string,
    bytes: Uint8Array,
    type = 'image/png',
  ) => {
    const ticket = await images.createUpload('TR', kind, id, type, bytes.length);
    storage.upload(ticket.key, bytes, type);
    return ticket.key;
  };
  const option = () => ctx.dbs.TR.attributeOption.findUnique({ where: { id: VALORANT } });
  return { ...ctx, storage, images, admin, upload, option };
}

const keyOf = (promise: Promise<unknown>) => rejection(promise).then((e) => e.key);

describe('CatalogImagesService (giydirme e1)', () => {
  it('yükleme adresi: tür ve boyut sınırlı, anahtar kaydın klasöründe', async () => {
    const { images } = await setup();
    const ticket = await images.createUpload('TR', 'options', VALORANT, 'image/webp', 1000);
    expect(ticket.key).toMatch(new RegExp(`^uploads/catalog/tr/${VALORANT}/[0-9a-f-]{36}\\.webp$`));
    for (const [type, size] of [
      ['image/gif', 1000],
      ['image/svg+xml', 1000],
      ['image/png', 0],
      ['image/png', MAX_CATALOG_IMAGE_BYTES + 1],
      ['constructor', 1000],
    ] as const) {
      expect(await keyOf(images.createUpload('TR', 'options', VALORANT, type, size))).toBe(
        'catalog.errors.image',
      );
    }
    expect(await keyOf(images.createUpload('TR', 'options', EPIN, 'image/png', 10))).toBe(
      'catalog.errors.optionNotFound',
    );
    expect(await keyOf(images.createUpload('TR', 'categories', 'x', 'image/png', 10))).toBe(
      'catalog.errors.categoryNotFound',
    );
  });

  it('afiş 600×800, simge 96×96 WebP olur; satır klasörü tutar, listede adres görünür', async () => {
    const { images, storage, upload, option, admin, dbs, catalog } = await setup();
    const invalidate = vi.spyOn(catalog, 'invalidate');
    const key = await upload('options', VALORANT, await picture(1200, 1600));
    const result = await images.setImage('TR', 'options', VALORANT, key, actor, meta);

    const { imageKey } = (await option())!;
    expect(imageKey).toMatch(/^public\/catalog\/[0-9a-f-]{36}$/);
    expect(result).toEqual({
      imageUrl: `http://media.test/${imageKey}/poster.webp`,
      iconUrl: `http://media.test/${imageKey}/icon.webp`,
    });
    const size = async (name: string) => {
      const { width, height, format } = await sharp(
        storage.binaries.get(`${imageKey}/${name}`),
      ).metadata();
      return { width, height, format };
    };
    expect(await size('poster.webp')).toEqual({ width: 600, height: 800, format: 'webp' });
    expect(await size('icon.webp')).toEqual({ width: 96, height: 96, format: 'webp' });
    expect(storage.objects.get(`${imageKey}/poster.webp`)?.cacheControl).toContain('immutable');
    // Geçici yükleme silinir.
    expect(storage.objects.has(key)).toBe(false);
    expect(invalidate).toHaveBeenCalledWith('TR');

    const listed = (await admin.listOptions('TR', GAME)).find((o) => o.value === 'valorant');
    expect(listed?.imageUrl).toBe(result.imageUrl);
    const audits = await dbs.TR.auditLog.findMany({
      where: { action: 'catalog.image_changed', targetId: VALORANT },
    });
    expect(audits).toHaveLength(1);
  });

  it('kategori afişi de yüklenir ve kaldırılır; herkese açık dosya silinmez', async () => {
    const { images, storage, upload, admin, dbs } = await setup();
    const key = await upload('categories', EPIN, await picture(600, 800, 'jpeg'), 'image/jpeg');
    await images.setImage('TR', 'categories', EPIN, key, actor, meta);
    const row = () => dbs.TR.category.findUnique({ where: { id: EPIN } });
    const { imageKey } = (await row())!;
    const listed = (await admin.listCategories('TR')).find((c) => c.id === EPIN);
    expect(listed?.imageUrl).toBe(`http://media.test/${imageKey}/poster.webp`);

    await images.removeImage('TR', 'categories', EPIN, actor, meta);
    expect((await row())!.imageKey).toBeNull();
    // Diğer market aynı dosyayı gösteriyor olabilir (kopyalama anahtarı taşır).
    expect(storage.objects.has(`${imageKey}/poster.webp`)).toBe(true);
  });

  it('bozuk, küçük, büyük ya da resim olmayan dosyada hata; eski afiş kalır', async () => {
    const { images, storage, upload, option } = await setup();
    const good = await upload('options', VALORANT, await picture(600, 800));
    await images.setImage('TR', 'options', VALORANT, good, actor, meta);
    const before = (await option())!.imageKey;
    const attempt = async (bytes: Uint8Array, type = 'image/png') => {
      const key = await upload('options', VALORANT, bytes, type);
      return keyOf(images.setImage('TR', 'options', VALORANT, key, actor, meta));
    };
    expect(await attempt(await picture(599, 800))).toBe('catalog.errors.imageSize');
    expect(await attempt(await picture(600, 799))).toBe('catalog.errors.imageSize');
    expect(await attempt(new TextEncoder().encode('<svg/>'))).toBe('catalog.errors.image');
    // Başlığı PNG, içeriği GIF.
    expect(await attempt(await picture(600, 800, 'gif'))).toBe('catalog.errors.image');
    // Üst bilgisi sağlam, gövdesi kesik.
    const cut = await picture(900, 1200, 'jpeg');
    expect(await attempt(cut.subarray(0, 400), 'image/jpeg')).toBe('catalog.errors.image');

    // İmzalı adresten sonra büyüyen nesne.
    const grown = await upload('options', VALORANT, await picture(600, 800));
    storage.objects.set(grown, { contentType: 'image/png', size: MAX_CATALOG_IMAGE_BYTES + 1 });
    expect(await keyOf(images.setImage('TR', 'options', VALORANT, grown, actor, meta))).toBe(
      'catalog.errors.image',
    );
    expect((await option())!.imageKey).toBe(before);
  });

  it('başka kaydın ya da herkese açık bir dosyanın anahtarı kabul edilmez', async () => {
    const { images, storage, upload, option } = await setup();
    const other = await upload('categories', EPIN, await picture(600, 800));
    storage.upload('public/ads/x.webp', await picture(600, 800, 'webp'), 'image/webp');
    for (const key of [
      other,
      'public/ads/x.webp',
      `uploads/catalog/tr/${VALORANT}/../${EPIN}/a.png`,
      `uploads/catalog/tr/${VALORANT}/yok.png`,
    ]) {
      expect(await keyOf(images.setImage('TR', 'options', VALORANT, key, actor, meta)), key).toBe(
        'catalog.errors.image',
      );
    }
    expect((await option())!.imageKey ?? null).toBeNull();
  });

  it('arşivli kayda afiş konmaz', async () => {
    const { images, dbs } = await setup();
    await dbs.TR.attributeOption.update({
      where: { id: VALORANT },
      data: { archivedAt: new Date() },
    });
    expect(await keyOf(images.createUpload('TR', 'options', VALORANT, 'image/png', 10))).toBe(
      'catalog.errors.optionNotFound',
    );
  });

  it('markete kopyalama afişi de taşır', async () => {
    const { images, upload, admin, option, dbs } = await setup();
    const digital = stableId('category:digital');
    for (const [kind, id] of [
      ['options', VALORANT],
      ['categories', EPIN],
    ] as const) {
      const key = await upload(kind, id, await picture(600, 800));
      await images.setImage('TR', kind, id, key, actor, meta);
    }
    await admin.syncToMarket('TR', digital, 'BG', actor, meta);
    const copied = await dbs.BG.attributeOption.findUnique({ where: { id: VALORANT } });
    expect(copied!.imageKey).toBe((await option())!.imageKey);
    expect((await dbs.BG.category.findUnique({ where: { id: EPIN } }))!.imageKey).toBeTruthy();
  });
});
