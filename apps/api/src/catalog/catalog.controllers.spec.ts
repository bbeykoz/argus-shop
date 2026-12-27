import { authFor, meta, rejection } from '../../test/kyc-helpers.js';
import { CatalogImagesController } from './catalog-images.controller.js';
import type { CatalogImagesService } from './catalog-images.service.js';
import type { CatalogAdminService } from './catalog-admin.service.js';
import { CatalogAdminController } from './catalog-admin.controller.js';
import { CatalogController } from './catalog.controller.js';
import type { CatalogService } from './catalog.service.js';

const ctx = { market: 'BG', locale: 'tr' } as const;

describe('CatalogController', () => {
  const service = {
    tree: vi.fn(async () => []),
    bySlug: vi.fn(async () => ({})),
    publicSchema: vi.fn(async () => ({})),
    dependentOptions: vi.fn(async () => []),
  };
  const controller = new CatalogController(service as unknown as CatalogService);

  it('istek bağlamının market ve diliyle okur', async () => {
    await controller.tree(ctx);
    await controller.bySlug(ctx, 'avtomobili');
    await controller.schema(ctx, 'id');
    await controller.options(ctx, 'id', 'model', 'renault');
    expect(service.tree).toHaveBeenCalledWith('BG', 'tr');
    expect(service.bySlug).toHaveBeenCalledWith('BG', 'tr', 'avtomobili');
    expect(service.publicSchema).toHaveBeenCalledWith('BG', 'tr', 'id');
    expect(service.dependentOptions).toHaveBeenCalledWith('BG', 'tr', 'id', 'model', 'renault');
  });

  it('geçersiz adres parçası ve üst değer veritabanına gitmeden 404', async () => {
    service.bySlug.mockClear();
    for (const slug of ['A', 'a b', 'x'.repeat(121)]) {
      expect(
        (await rejection(Promise.resolve().then(() => controller.bySlug(ctx, slug)))).key,
      ).toBe('catalog.errors.categoryNotFound');
    }
    for (const parent of [undefined, 'x'.repeat(101)]) {
      expect(
        (await rejection(Promise.resolve().then(() => controller.options(ctx, 'id', 'k', parent))))
          .key,
      ).toBe('catalog.errors.attributeNotFound');
    }
    expect(service.bySlug).not.toHaveBeenCalled();
  });
});

describe('CatalogAdminController', () => {
  const calls: [string, unknown[]][] = [];
  const service = new Proxy(
    {},
    {
      get:
        (_target, name: string) =>
        async (...args: unknown[]) => {
          calls.push([name, args]);
          return { ok: name };
        },
    },
  ) as CatalogAdminService;
  const controller = new CatalogAdminController(service);
  const user = authFor('TR');

  it('yoldaki marketi büyük harfe çevirip servise iletir', async () => {
    const body = {} as never;
    await expect(controller.categories('bg')).resolves.toEqual({ ok: 'listCategories' });
    await controller.createCategory('tr', body, user, meta);
    await controller.updateCategory('tr', 'c', body, user, meta);
    await controller.archiveCategory('tr', 'c', user, meta);
    await controller.sync('tr', 'c', { targetMarket: 'BG' }, user, meta);
    await controller.attributes('tr', 'c');
    await controller.createAttribute('tr', 'c', body, user, meta);
    await controller.updateAttribute('tr', 'a', body, user, meta);
    await controller.archiveAttribute('tr', 'a', user, meta);
    await controller.options('tr', 'a', 'renault');
    await controller.options('tr', 'a', undefined);
    await controller.createOption('tr', 'a', body, user, meta);
    await controller.importOptions('tr', 'a', { csv: 'x' }, user, meta);
    await controller.updateOption('tr', 'o', body, user, meta);
    expect(calls.map(([name, args]) => [name, args[0]])).toEqual([
      ['listCategories', 'BG'],
      ['createCategory', 'TR'],
      ['updateCategory', 'TR'],
      ['archiveCategory', 'TR'],
      ['syncToMarket', 'TR'],
      ['listAttributes', 'TR'],
      ['createAttribute', 'TR'],
      ['updateAttribute', 'TR'],
      ['archiveAttribute', 'TR'],
      ['listOptions', 'TR'],
      ['listOptions', 'TR'],
      ['createOption', 'TR'],
      ['importOptions', 'TR'],
      ['updateOption', 'TR'],
    ]);
    expect(calls[4]?.[1]).toEqual(['TR', 'c', 'BG', user, meta]);
    expect(calls[9]?.[1]).toEqual(['TR', 'a', 'renault']);
    expect(calls[10]?.[1]).toEqual(['TR', 'a', undefined]);
    expect(calls[12]?.[1]).toEqual(['TR', 'a', 'x', user, meta]);
  });
});

describe('CatalogImagesController', () => {
  const service = {
    createUpload: vi.fn(async () => ({ key: 'k' })),
    setImage: vi.fn(async () => ({ imageUrl: 'a', iconUrl: 'b' })),
    removeImage: vi.fn(async () => undefined),
  };
  const controller = new CatalogImagesController(service as unknown as CatalogImagesService);
  const user = authFor('TR');

  it('market ve kayıt türünü servise iletir; bilinmeyen tür bulunamaz', async () => {
    await controller.upload('bg', 'options', 'o', { contentType: 'image/png', size: 5 });
    expect(service.createUpload).toHaveBeenCalledWith('BG', 'options', 'o', 'image/png', 5);
    await controller.set('tr', 'categories', 'c', { key: 'k' }, user, meta);
    expect(service.setImage).toHaveBeenCalledWith('TR', 'categories', 'c', 'k', user, meta);
    await controller.remove('tr', 'options', 'o', user, meta);
    expect(service.removeImage).toHaveBeenCalledWith('TR', 'options', 'o', user, meta);
    expect(
      (
        await rejection(
          controller.upload('tr', 'attributes', 'a', { contentType: 'image/png', size: 5 }),
        )
      ).key,
    ).toBe('common.errors.notFound');
  });
});
