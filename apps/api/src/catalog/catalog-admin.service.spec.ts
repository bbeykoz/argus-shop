import { seededCatalog } from '../../test/catalog-helpers.js';
import { authFor, meta, rejection, USER_ID } from '../../test/kyc-helpers.js';
import { MemoryStorage } from '../../test/memory-storage.js';
import type { StorageService } from '../storage/storage.service.js';
import { CatalogAdminService, MAX_IMPORT_ROWS, pathIds } from './catalog-admin.service.js';
import { optionUpdateSchema } from './catalog.schemas.js';
import { stableId } from './seed/stable-id.js';

const id = (key: string) => stableId(`category:${key}`);
const attr = (category: string, key: string) => stableId(`attribute:${category}:${key}`);
const CARS = id('vehicles.cars');
const VEHICLES = id('vehicles');
const names = (name: string) => ({ tr: name, bg: name, en: name });
const actor = authFor('TR');
const MISSING = '0193a5b2-7c1e-7f00-8a00-000000000000';

async function setup(staffMarkets: ('TR' | 'BG')[] = ['TR', 'BG']) {
  const ctx = await seededCatalog();
  await ctx.dbs.TR.user.create({ data: { id: USER_ID, staffMarkets } });
  const admin = new CatalogAdminService(
    ctx.databases,
    ctx.catalog,
    ctx.audit,
    new MemoryStorage() as unknown as StorageService,
  );
  return { ...ctx, admin };
}

const keyOf = (promise: Promise<unknown>) => rejection(promise).then((e) => e.key);

describe('pathIds', () => {
  it('yoldan kimlikler', () => {
    expect(pathIds('/a/b/')).toEqual(['a', 'b']);
  });
});

describe('CatalogAdminService kategoriler', () => {
  it('listeler: tüm dillerdeki adlar, adresler, alan sayısı', async () => {
    const { admin, dbs } = await setup();
    await dbs.TR.category.updateMany({
      where: { key: 'digital.gameAccount' },
      data: { enabled: false },
    });
    const list = await admin.listCategories('TR');
    expect(list.find((c) => c.id === CARS)).toMatchObject({
      parentId: VEHICLES,
      names: { tr: 'Otomobil', bg: 'Автомобили', en: 'Cars' },
      slugs: { tr: 'otomobil' },
      // Marka, model, vites, kasa, donanım ve 13 boya/değişen parçası (giydirme b2).
      attributeCount: 21,
      enabled: true,
    });
    // Kapalı kategoriler yönetimde görünür.
    expect(list.find((c) => c.key === 'digital.gameAccount')?.enabled).toBe(false);
  });

  it('oluşturur: ilan tipi üstten, adres addan; çakışmada üst adla; verilen adres çakışırsa hata', async () => {
    const { admin, catalog, dbs } = await setup();
    const { id: created } = await admin.createCategory(
      'TR',
      { key: 'vehicles.other', parentId: VEHICLES, names: names('Otomobil') },
      actor,
      meta,
    );
    const row = await dbs.TR.category.findUnique({ where: { id: created } });
    expect(row).toMatchObject({
      listingType: 'VEHICLE',
      depth: 1,
      path: `/${VEHICLES}/${created}/`,
    });
    const slugs = await dbs.TR.categorySlug.findMany({ where: { categoryId: created } });
    // Türkçe adres dolu: üst kategorinin adresiyle; diğer dillerde ad boşta.
    expect(Object.fromEntries(slugs.map((s) => [s.locale, s.slug]))).toEqual({
      tr: 'vasita-otomobil',
      bg: 'otomobil',
      en: 'otomobil',
    });
    expect((await catalog.bySlug('TR', 'tr', 'vasita-otomobil')).id).toBe(created);

    expect(
      await keyOf(
        admin.createCategory('TR', { key: 'vehicles.other', names: names('X') }, actor, meta),
      ),
    ).toBe('catalog.errors.keyTaken');
    expect(
      await keyOf(
        admin.createCategory(
          'TR',
          { key: 'z', listingType: 'SERVICE', names: names('Z'), slugs: { tr: 'otomobil' } },
          actor,
          meta,
        ),
      ),
    ).toBe('catalog.errors.slugTaken');
    // Sabit sayfa yolu kategori adresi olamaz (kategoriler kökte).
    expect(
      await keyOf(
        admin.createCategory(
          'TR',
          { key: 'z', listingType: 'SERVICE', names: names('Z'), slugs: { tr: 'arama' } },
          actor,
          meta,
        ),
      ),
    ).toBe('catalog.errors.slugTaken');
    const { id: search } = await admin.createCategory(
      'TR',
      { key: 'search', listingType: 'SERVICE', names: names('Arama') },
      actor,
      meta,
    );
    const searchSlugs = await dbs.TR.categorySlug.findMany({ where: { categoryId: search } });
    expect(Object.fromEntries(searchSlugs.map((s) => [s.locale, s.slug]))).toEqual({
      tr: 'arama-2',
      bg: 'arama',
      en: 'arama',
    });
    expect(
      await keyOf(admin.createCategory('TR', { key: 'root', names: names('Kök') }, actor, meta)),
    ).toBe('common.errors.validation');
    expect(
      await keyOf(
        admin.createCategory('TR', { key: 'q', parentId: MISSING, names: names('Q') }, actor, meta),
      ),
    ).toBe('catalog.errors.categoryNotFound');
    // Başarısız işlemden kayıt kalmaz.
    expect(await dbs.TR.category.count({ where: { key: 'z' } })).toBe(0);
  });

  it('üst kategorisiz aynı ad sayıyla ayrışır', async () => {
    const { admin, dbs } = await setup();
    const make = (key: string) =>
      admin.createCategory(
        'TR',
        { key, listingType: 'SERVICE', names: names('Tekrar') },
        actor,
        meta,
      );
    await make('r1');
    await make('r2');
    const { id: third } = await make('r3');
    const slug = await dbs.TR.categorySlug.findUnique({
      where: { categoryId_locale: { categoryId: third, locale: 'tr' } },
    });
    expect(slug?.slug).toBe('tekrar-3');
  });

  it('günceller: ad, adres, görünürlük, sıra, ikon, ilan tipi; denetim kaydı', async () => {
    const { admin, dbs } = await setup();
    await admin.updateCategory(
      'TR',
      CARS,
      {
        names: { tr: 'Binek' },
        slugs: { tr: 'binek' },
        enabled: false,
        sortOrder: 3,
        icon: 'car',
        listingType: 'PHYSICAL',
      },
      actor,
      meta,
    );
    expect(await dbs.TR.category.findUnique({ where: { id: CARS } })).toMatchObject({
      enabled: false,
      sortOrder: 3,
      icon: 'car',
      listingType: 'PHYSICAL',
    });
    const [list] = (await admin.listCategories('TR')).filter((c) => c.id === CARS);
    expect(list).toMatchObject({
      names: { tr: 'Binek', bg: 'Автомобили' },
      slugs: { tr: 'binek' },
    });
    const audit = await dbs.TR.auditLog.findFirst({
      where: { action: 'catalog.category_updated' },
    });
    expect(audit).toMatchObject({ actorId: USER_ID, targetId: CARS });
    expect(audit?.metadata).toEqual({
      fields: ['names', 'slugs', 'enabled', 'sortOrder', 'icon', 'listingType'],
    });
    // Değişmeyen alanlara dokunulmaz.
    await admin.updateCategory('TR', CARS, {}, actor, meta);
    expect((await dbs.TR.category.findUnique({ where: { id: CARS } }))?.sortOrder).toBe(3);
  });

  it('taşır: alt ağacın yolu ve derinliği; döngü, arşivli veya geçersiz üst reddedilir', async () => {
    const { admin, dbs } = await setup();
    const housing = id('realEstate.housing');
    const sale = id('realEstate.housing.sale');
    await admin.updateCategory('TR', housing, { parentId: VEHICLES }, actor, meta);
    expect(await dbs.TR.category.findUnique({ where: { id: sale } })).toMatchObject({
      path: `/${VEHICLES}/${housing}/${sale}/`,
      depth: 2,
    });
    await admin.updateCategory('TR', housing, { parentId: null }, actor, meta);
    expect(await dbs.TR.category.findUnique({ where: { id: sale } })).toMatchObject({
      path: `/${housing}/${sale}/`,
      depth: 1,
      parentId: housing,
    });
    await admin.archiveCategory('TR', id('parts'), actor, meta);
    for (const parentId of [sale, housing, 'bad', MISSING, id('parts')]) {
      expect(await keyOf(admin.updateCategory('TR', housing, { parentId }, actor, meta))).toBe(
        'catalog.errors.invalidParent',
      );
    }
  });

  it('arşivler: alt ağaç da gizlenir; arşivli kategori bulunmaz', async () => {
    const { admin, catalog, dbs } = await setup();
    await admin.archiveCategory('TR', VEHICLES, actor, meta);
    expect(await dbs.TR.category.count({ where: { archivedAt: { not: null } } })).toBe(15);
    expect((await rejection(catalog.bySlug('TR', 'tr', 'otomobil'))).key).toBe(
      'catalog.errors.categoryNotFound',
    );
    expect(await keyOf(admin.archiveCategory('TR', CARS, actor, meta))).toBe(
      'catalog.errors.categoryNotFound',
    );
    expect(await keyOf(admin.listAttributes('TR', 'x'))).toBe('catalog.errors.categoryNotFound');
  });
});

describe('CatalogAdminService alanlar', () => {
  it('listeler: miras işareti, metinler, seçenek sayısı', async () => {
    const { admin } = await setup();
    const list = await admin.listAttributes('BG', CARS);
    expect(list.find((a) => a.key === 'km')).toMatchObject({
      inherited: true,
      categoryId: VEHICLES,
      names: { bg: 'Пробег' },
      units: { tr: 'km' },
      hints: {},
      optionCount: 0,
    });
    expect(list.find((a) => a.key === 'brand')).toMatchObject({ inherited: false, optionCount: 8 });
  });

  it('oluşturur, günceller, arşivler; arşivli anahtar yeniden canlanır', async () => {
    const { admin, catalog, dbs } = await setup();
    const { id: created } = await admin.createAttribute(
      'TR',
      CARS,
      {
        key: 'seats',
        type: 'NUMBER',
        min: 1,
        max: 9,
        maxLength: 5,
        names: names('Koltuk'),
        units: names('adet'),
        hints: names('Sürücü dahil'),
      },
      actor,
      meta,
    );
    const row = await dbs.TR.attributeDefinition.findUnique({ where: { id: created } });
    expect(row).toMatchObject({ minValue: 1, maxValue: 9, maxLength: null, required: false });
    expect(
      (await catalog.publicSchema('TR', 'tr', CARS)).attributes.find((a) => a.key === 'seats'),
    ).toMatchObject({
      key: 'seats',
      unit: 'adet',
      hint: 'Sürücü dahil',
    });

    await admin.updateAttribute(
      'TR',
      created,
      {
        required: true,
        filterable: true,
        sortOrder: -1,
        max: 8,
        maxLength: 3,
        names: { en: 'Seats' },
      },
      actor,
      meta,
    );
    expect(await dbs.TR.attributeDefinition.findUnique({ where: { id: created } })).toMatchObject({
      required: true,
      filterable: true,
      sortOrder: -1,
      maxValue: 8,
      minValue: 1,
      maxLength: null,
    });
    expect(await keyOf(admin.updateAttribute('TR', created, { min: 10 }, actor, meta))).toBe(
      'catalog.errors.invalidRange',
    );

    await admin.archiveAttribute('TR', created, actor, meta);
    expect(await keyOf(admin.archiveAttribute('TR', created, actor, meta))).toBe(
      'catalog.errors.attributeNotFound',
    );
    // Arşivdeki anahtar farklı tiple canlanmaz; aynı tiple aynı kayıt canlanır.
    expect(
      await keyOf(
        admin.createAttribute(
          'TR',
          CARS,
          { key: 'seats', type: 'TEXT', names: names('Koltuk') },
          actor,
          meta,
        ),
      ),
    ).toBe('catalog.errors.keyTaken');
    const revived = await admin.createAttribute(
      'TR',
      CARS,
      { key: 'seats', type: 'NUMBER', min: 2, names: names('Koltuk') },
      actor,
      meta,
    );
    expect(await dbs.TR.attributeDefinition.findUnique({ where: { id: created } })).toMatchObject({
      archivedAt: null,
      minValue: 2,
      maxValue: null,
    });
    expect(revived.id).not.toBe(created);
    expect(
      await dbs.TR.attributeDefinition.count({ where: { categoryId: CARS, key: 'seats' } }),
    ).toBe(1);

    const { id: note } = await admin.createAttribute(
      'TR',
      CARS,
      { key: 'note', type: 'TEXT', maxLength: 4, names: names('Not') },
      actor,
      meta,
    );
    await admin.updateAttribute('TR', note, { maxLength: 9 }, actor, meta);
    expect((await dbs.TR.attributeDefinition.findUnique({ where: { id: note } }))?.maxLength).toBe(
      9,
    );
  });

  it('kurallar: anahtar tekil, bağımlılık yalnızca seçimden seçime, aralık', async () => {
    const { admin } = await setup();
    const create = (input: Record<string, unknown>) =>
      keyOf(
        admin.createAttribute(
          'TR',
          CARS,
          { key: 'k', type: 'SELECT', names: names('K'), ...input } as never,
          actor,
          meta,
        ),
      );
    expect(await create({ key: 'brand' })).toBe('catalog.errors.keyTaken');
    expect(await create({ dependsOn: 'km' })).toBe('catalog.errors.invalidDependsOn');
    expect(await create({ dependsOn: 'nope' })).toBe('catalog.errors.invalidDependsOn');
    expect(await create({ type: 'TEXT', dependsOn: 'brand' })).toBe(
      'catalog.errors.invalidDependsOn',
    );
    expect(await create({ key: 'k', dependsOn: 'k' })).toBe('catalog.errors.invalidDependsOn');
    expect(await create({ type: 'NUMBER', min: 3, max: 1 })).toBe('catalog.errors.invalidRange');
    const model = attr('vehicles.cars', 'model');
    await admin.updateAttribute('TR', model, { dependsOn: null }, actor, meta);
    expect(
      await keyOf(admin.updateAttribute('TR', model, { dependsOn: 'year' }, actor, meta)),
    ).toBe('catalog.errors.invalidDependsOn');
    expect(await keyOf(admin.updateAttribute('TR', 'x', {}, actor, meta))).toBe(
      'catalog.errors.attributeNotFound',
    );
  });

  it('bağımlılık döngüsü kurulamaz: marka, altındaki seriye bağlanamaz', async () => {
    const { admin } = await setup();
    const brand = attr('vehicles.cars', 'brand');
    expect(
      await keyOf(admin.updateAttribute('TR', brand, { dependsOn: 'series' }, actor, meta)),
    ).toBe('catalog.errors.invalidDependsOn');
    expect(
      await keyOf(admin.updateAttribute('TR', brand, { dependsOn: 'model' }, actor, meta)),
    ).toBe('catalog.errors.invalidDependsOn');
  });

  it('listesi başka kategorilerde kullanılan alan arşivlenmez', async () => {
    const { admin, dbs } = await setup();
    const gear = attr('vehicles.cars', 'gear');
    expect(await keyOf(admin.archiveAttribute('TR', gear, actor, meta))).toBe(
      'catalog.errors.sharedOptions',
    );
    // Kullananlar arşivlenince serbest kalır.
    await dbs.TR.attributeDefinition.updateMany({
      where: { optionsFromId: gear },
      data: { archivedAt: new Date() },
    });
    await expect(admin.archiveAttribute('TR', gear, actor, meta)).resolves.toBeUndefined();
  });

  it('arşivden canlanan alan otomobilin listesine bağlı kalmaz, kendi listesini tutar', async () => {
    const { admin, dbs } = await setup();
    const suvGear = attr('vehicles.suv', 'gear');
    await admin.archiveAttribute('TR', suvGear, actor, meta);
    await admin.createAttribute(
      'TR',
      id('vehicles.suv'),
      { key: 'gear', type: 'SELECT', names: names('Vites') },
      actor,
      meta,
    );
    expect(await dbs.TR.attributeDefinition.findUnique({ where: { id: suvGear } })).toMatchObject({
      archivedAt: null,
      optionsFromId: null,
    });
    expect(await admin.listOptions('TR', suvGear)).toEqual([]);
  });
});

describe('CatalogAdminService seçenekler', () => {
  const brand = attr('vehicles.cars', 'brand');
  const model = attr('vehicles.cars', 'series');

  it('ortak listeli alan: otomobilin listesini gösterir, eklenen seçenek ikisinde de olur', async () => {
    const { admin, catalog, dbs } = await setup();
    const suv = id('vehicles.suv');
    const shared = attr('vehicles.suv', 'series');
    expect((await admin.listOptions('TR', shared, 'fiat')).map((o) => o.value)).toContain(
      'fiat-egea',
    );
    const listed = await admin.listAttributes('TR', suv);
    const cars = await admin.listAttributes('TR', CARS);
    const countOf = (list: typeof listed) => list.find((a) => a.key === 'series')!.optionCount;
    expect(countOf(listed)).toBe(countOf(cars));
    expect(countOf(listed)).toBeGreaterThan(20);

    await admin.createOption(
      'TR',
      shared,
      { value: 'fiat-fullback', parentValue: 'fiat', labels: names('Fullback') },
      actor,
      meta,
    );
    await admin.importOptions(
      'TR',
      shared,
      'value,parent,tr,bg,en\nfiat-strada,fiat,Strada,Strada,Strada',
      actor,
      meta,
    );
    for (const category of [CARS, suv]) {
      const values = (await catalog.dependentOptions('TR', 'tr', category, 'series', 'fiat')).map(
        (o) => o.value,
      );
      expect(values).toEqual(expect.arrayContaining(['fiat-fullback', 'fiat-strada']));
    }
    expect(await dbs.TR.attributeOption.count({ where: { attributeId: shared } })).toBe(0);
  });

  it('listeler (üst seçime göre de), ekler, günceller, arşivler', async () => {
    const { admin, catalog, dbs } = await setup();
    const fiat = await admin.listOptions('TR', model, 'fiat');
    expect(fiat.map((o) => o.value)).toEqual(['fiat-doblo', 'fiat-egea', 'fiat-punto']);
    expect(fiat[1]?.labels).toEqual(names('Egea'));
    expect(await admin.listOptions('TR', brand)).toHaveLength(8);

    await admin.createOption(
      'TR',
      model,
      { value: 'fiat-500', parentValue: 'fiat', labels: names('500'), sortOrder: 9 },
      actor,
      meta,
    );
    await expect(
      catalog.dependentOptions('TR', 'tr', CARS, 'series', 'fiat'),
    ).resolves.toContainEqual({
      value: 'fiat-500',
      label: '500',
    });
    expect(
      await keyOf(
        admin.createOption(
          'TR',
          model,
          { value: 'fiat-500', parentValue: 'fiat', labels: names('5') },
          actor,
          meta,
        ),
      ),
    ).toBe('catalog.errors.keyTaken');
    expect(
      await keyOf(admin.createOption('TR', model, { value: 'x', labels: names('X') }, actor, meta)),
    ).toBe('catalog.errors.parentOptionRequired');
    expect(
      await keyOf(
        admin.createOption(
          'TR',
          model,
          { value: 'x', parentValue: 'tesla', labels: names('X') },
          actor,
          meta,
        ),
      ),
    ).toBe('catalog.errors.parentOptionRequired');
    expect(
      await keyOf(
        admin.createOption(
          'TR',
          attr('vehicles', 'km'),
          { value: 'x', labels: names('X') },
          actor,
          meta,
        ),
      ),
    ).toBe('catalog.errors.optionsNotAllowed');
    expect(await keyOf(admin.listOptions('TR', model, 'tesla'))).toBe(
      'catalog.errors.parentOptionRequired',
    );

    const option = (await admin.listOptions('TR', brand)).find((o) => o.value === 'renault');
    await admin.updateOption(
      'TR',
      option!.id,
      { labels: { tr: 'Reno' }, sortOrder: 99 },
      actor,
      meta,
    );
    await admin.updateOption('TR', option!.id, { archived: true }, actor, meta);
    expect(await dbs.TR.attributeOption.findUnique({ where: { id: option!.id } })).toMatchObject({
      sortOrder: 99,
      archivedAt: expect.any(Date),
    });
    expect((await admin.listOptions('TR', brand)).map((o) => o.value)).not.toContain('renault');
    // Arşivli üst seçenek altına yeni seçenek eklenmez.
    expect(
      await keyOf(
        admin.createOption(
          'TR',
          model,
          { value: 'renault-zoe', parentValue: 'renault', labels: names('Zoe') },
          actor,
          meta,
        ),
      ),
    ).toBe('catalog.errors.parentOptionRequired');
    await admin.updateOption('TR', option!.id, { archived: false }, actor, meta);
    expect((await admin.listOptions('TR', brand)).map((o) => o.value)).toContain('renault');
    // Arşivli değer aynı değerle yeniden eklenince canlanır.
    await admin.updateOption('TR', option!.id, { archived: true }, actor, meta);
    await admin.createOption(
      'TR',
      brand,
      { value: 'renault', labels: names('Renault') },
      actor,
      meta,
    );
    expect((await admin.listOptions('TR', brand)).map((o) => o.value)).toContain('renault');
    expect(await keyOf(admin.updateOption('TR', MISSING, {}, actor, meta))).toBe(
      'catalog.errors.optionNotFound',
    );
    expect(await keyOf(admin.updateOption('TR', 'x', {}, actor, meta))).toBe(
      'catalog.errors.optionNotFound',
    );
  });

  it('CSV ile yükler; başlık, satır, sınır hataları; tek işlem', async () => {
    const { admin, dbs } = await setup();
    const header = 'value,parent,tr,bg,en';
    await expect(
      admin.importOptions(
        'TR',
        model,
        `${header}\nfiat-tipo,fiat,Tipo,Tipo,Tipo\nfiat-egea,fiat,Egea,Егеа,Egea`,
        actor,
        meta,
      ),
    ).resolves.toEqual({ created: 1, updated: 1 });
    const egea = await dbs.TR.attributeOption.findUnique({
      where: { attributeId_value: { attributeId: model, value: 'fiat-egea' } },
    });
    expect(egea?.sortOrder).toBe(1);

    const error = async (csv: string) => {
      const e = await rejection(admin.importOptions('TR', model, csv, actor, meta));
      return [e.key, e.details.values];
    };
    expect(await error('a,b\n')).toEqual(['catalog.errors.invalidCsv', { line: 1 }]);
    expect(await error('')).toEqual(['catalog.errors.invalidCsv', { line: 1 }]);
    expect(await error(`${header}\n"open`)).toEqual(['catalog.errors.invalidCsv', { line: 2 }]);
    expect(await error(`${header}\nok,fiat,A,A,A\nBad,fiat,A,A,A`)).toEqual([
      'catalog.errors.invalidCsv',
      { line: 3 },
    ]);
    expect(await error(`${header}\nok,fiat,A,A`)).toEqual([
      'catalog.errors.invalidCsv',
      { line: 2 },
    ]);
    expect(await error(`${header}\nok,fiat,A,,A`)).toEqual([
      'catalog.errors.invalidCsv',
      { line: 2 },
    ]);
    expect(await error(`${header}\nok,fiat,${'x'.repeat(301)},A,A`)).toEqual([
      'catalog.errors.invalidCsv',
      { line: 2 },
    ]);
    const rows = Array.from({ length: MAX_IMPORT_ROWS + 1 }, (_, i) => `v${i},fiat,A,A,A`);
    expect(await error([header, ...rows].join('\n'))).toEqual([
      'catalog.errors.tooManyRows',
      { max: MAX_IMPORT_ROWS },
    ]);
    expect(await error(`${header}\nfiat-x,fiat,X,X,X\nzz,tesla,Z,Z,Z`)).toEqual([
      'catalog.errors.parentOptionRequired',
      undefined,
    ]);
    expect(await dbs.TR.attributeOption.count({ where: { value: 'fiat-x' } })).toBe(0);
  });
});

describe('CatalogAdminService markete kopyalama', () => {
  it('alt ağacı aynı kimliklerle kopyalar; hedefteki görünürlük korunur', async () => {
    const { admin, catalog, dbs } = await setup();
    const { id: vouchers } = await admin.createCategory(
      'TR',
      {
        key: 'digital.vouchers',
        parentId: id('digital'),
        names: { tr: 'Kupon', bg: 'Ваучери', en: 'Vouchers' },
      },
      actor,
      meta,
    );
    const { id: child } = await admin.createCategory(
      'TR',
      { key: 'digital.vouchers.food', parentId: vouchers, names: names('Yemek'), enabled: false },
      actor,
      meta,
    );
    const { id: store } = await admin.createAttribute(
      'TR',
      vouchers,
      { key: 'store', type: 'SELECT', names: names('Mağaza') },
      actor,
      meta,
    );
    await admin.createOption('TR', store, { value: 'a101', labels: names('A101') }, actor, meta);

    await expect(admin.syncToMarket('TR', vouchers, 'BG', actor, meta)).resolves.toEqual({
      categories: 2,
      attributes: 1,
      options: 1,
    });
    expect(await dbs.BG.category.findUnique({ where: { id: child } })).toMatchObject({
      enabled: false,
      depth: 2,
      path: `/${id('digital')}/${vouchers}/${child}/`,
    });
    await expect(catalog.bySlug('BG', 'bg', 'vaucheri')).resolves.toMatchObject({ id: vouchers });

    await dbs.BG.category.updateMany({ where: { id: vouchers }, data: { enabled: false } });
    await admin.updateCategory('TR', vouchers, { names: { bg: 'Купони' } }, actor, meta);
    await admin.syncToMarket('TR', vouchers, 'BG', actor, meta);
    expect(await dbs.BG.category.findUnique({ where: { id: vouchers } })).toMatchObject({
      enabled: false,
    });
    const [list] = (await admin.listCategories('BG')).filter((c) => c.id === vouchers);
    expect(list?.names.bg).toBe('Купони');
    const audit = await dbs.BG.auditLog.findFirst({ where: { action: 'catalog.synced' } });
    expect(audit?.metadata).toEqual({
      source: 'TR',
      categories: 2,
      attributes: 1,
      options: 1,
      actorMarket: 'TR',
    });
  });

  it('kök kategori ve hata durumları', async () => {
    const { admin, dbs } = await setup();
    const { id: root } = await admin.createCategory(
      'TR',
      { key: 'newRoot', listingType: 'JOB', names: names('Yeni Kök') },
      actor,
      meta,
    );
    await expect(admin.syncToMarket('TR', root, 'BG', actor, meta)).resolves.toMatchObject({
      categories: 1,
    });
    expect(await dbs.BG.category.findUnique({ where: { id: root } })).toMatchObject({
      path: `/${root}/`,
      depth: 0,
    });

    expect(await keyOf(admin.syncToMarket('TR', root, 'TR', actor, meta))).toBe(
      'catalog.errors.sameMarket',
    );
    // Üst kategori hedefte yoksa.
    const { id: orphan } = await admin.createCategory(
      'TR',
      { key: 'newRoot.child', parentId: root, names: names('Alt') },
      actor,
      meta,
    );
    await dbs.BG.category.updateMany({ where: { id: root }, data: { archivedAt: new Date() } });
    expect(await keyOf(admin.syncToMarket('TR', orphan, 'BG', actor, meta))).toBe(
      'catalog.errors.parentMissingInTarget',
    );
    // Hedefte aynı anahtar başka kimlikte.
    const { id: clash } = await admin.createCategory(
      'TR',
      { key: 'clash', listingType: 'JOB', names: names('Çakışma A') },
      actor,
      meta,
    );
    await admin.createCategory(
      'BG',
      { key: 'clash', listingType: 'JOB', names: names('Çakışma B') },
      actor,
      meta,
    );
    expect(await keyOf(admin.syncToMarket('TR', clash, 'BG', actor, meta))).toBe(
      'catalog.errors.keyTaken',
    );
    // Hedefte aynı adres başka kategoride.
    const { id: slugClash } = await admin.createCategory(
      'TR',
      { key: 'slugA', listingType: 'JOB', names: names('Adres'), slugs: { tr: 'ortak' } },
      actor,
      meta,
    );
    await admin.createCategory(
      'BG',
      { key: 'slugB', listingType: 'JOB', names: names('Adres B'), slugs: { tr: 'ortak' } },
      actor,
      meta,
    );
    expect(await keyOf(admin.syncToMarket('TR', slugClash, 'BG', actor, meta))).toBe(
      'catalog.errors.slugTaken',
    );
    // Hedefte aynı kategoride aynı alan anahtarı başka kimlikte.
    await admin.syncToMarket('TR', root, 'BG', actor, meta).catch(() => undefined);
    await dbs.BG.category.updateMany({ where: { id: root }, data: { archivedAt: null } });
    await admin.createAttribute(
      'TR',
      root,
      { key: 'pay', type: 'NUMBER', names: names('Ücret') },
      actor,
      meta,
    );
    await admin.createAttribute(
      'BG',
      root,
      { key: 'pay', type: 'NUMBER', names: names('Заплата') },
      actor,
      meta,
    );
    expect(await keyOf(admin.syncToMarket('TR', root, 'BG', actor, meta))).toBe(
      'catalog.errors.keyTaken',
    );
  });

  it('ortak listeli kategori: liste sahibi hedefte yoksa kopyalanmaz, birlikte kopyalanır', async () => {
    const { admin, dbs } = await setup();
    const vehicles = id('vehicles');
    const suv = id('vehicles.suv');
    await expect(admin.syncToMarket('TR', suv, 'BG', actor, meta)).resolves.toMatchObject({
      categories: 1,
    });
    await dbs.BG.attributeDefinition.deleteMany({ where: { categoryId: CARS } });
    await dbs.BG.attributeDefinition.deleteMany({ where: { categoryId: suv } });
    expect(await keyOf(admin.syncToMarket('TR', suv, 'BG', actor, meta))).toBe(
      'catalog.errors.parentMissingInTarget',
    );
    await admin.syncToMarket('TR', vehicles, 'BG', actor, meta);
    expect(
      await dbs.BG.attributeDefinition.findUnique({ where: { id: attr('vehicles.suv', 'brand') } }),
    ).toMatchObject({ optionsFromId: attr('vehicles.cars', 'brand') });
  });

  it('hedef markete yetkisi olmayan kopyalayamaz', async () => {
    const { admin } = await setup(['TR']);
    expect(await keyOf(admin.syncToMarket('TR', CARS, 'BG', actor, meta))).toBe(
      'staff.errors.marketForbidden',
    );
  });
});

describe('oyunlar için seçenek bilgileri (giydirme e1)', () => {
  const GAME = attr('digital', 'game');
  const game = async (ctx: Awaited<ReturnType<typeof setup>>, value: string) =>
    ctx.dbs.TR.attributeOption.findUnique({
      where: { attributeId_value: { attributeId: GAME, value } },
    });

  it('panelden ve CSV ile yeni açılan seçeneğin ekleme günü yazılır; tohumda ve güncellemede yazılmaz', async () => {
    const ctx = await setup();
    await ctx.admin.createOption(
      'TR',
      GAME,
      { value: 'yeni-oyun', labels: names('Yeni Oyun') },
      actor,
      meta,
    );
    expect((await game(ctx, 'yeni-oyun'))!.addedAt).toBeInstanceOf(Date);
    await ctx.admin.importOptions(
      'TR',
      GAME,
      'value,parent,tr,bg,en\nvalorant,,Valorant,Valorant,Valorant\ncsv-oyun,,Csv,Csv,Csv',
      actor,
      meta,
    );
    expect((await game(ctx, 'csv-oyun'))!.addedAt).toBeInstanceOf(Date);
    expect((await game(ctx, 'valorant'))!.addedAt ?? null).toBeNull();
  });

  it('markete kopyalama: aynı oyunun kimliği farklıysa hedefteki satır güncellenir', async () => {
    const ctx = await setup();
    await ctx.admin.createOption('TR', GAME, { value: 'aion', labels: names('Aion') }, actor, meta);
    const target = '0193a5b2-7c1e-7f00-8a00-0000000000a1';
    await ctx.dbs.BG.attributeOption.create({
      data: { id: target, attributeId: GAME, value: 'aion' },
    });
    await ctx.dbs.BG.translation.create({
      data: { entity: 'OPTION', entityId: target, locale: 'bg', field: 'name', value: 'Eski ad' },
    });
    await ctx.admin.createOption(
      'TR',
      attr('digital', 'gameServer'),
      { value: 'aion-1', labels: names('Aion 1'), parentValue: 'aion' },
      actor,
      meta,
    );
    await ctx.admin.syncToMarket('TR', id('digital'), 'BG', actor, meta);
    const inBg = (value: string, attributeId: string) =>
      ctx.dbs.BG.attributeOption.findUnique({
        where: { attributeId_value: { attributeId, value } },
      });
    expect((await inBg('aion', GAME))!.id).toBe(target);
    expect((await inBg('aion-1', attr('digital', 'gameServer')))!.parentOptionId).toBe(target);
    const texts = await ctx.dbs.BG.translation.findMany({ where: { entityId: target } });
    expect(texts.find((t: { locale: string }) => t.locale === 'bg')).toMatchObject({
      value: 'Aion',
    });
  });

  it('markete kopyalama: kaynakta afiş yoksa hedefin afişi kalır', async () => {
    const ctx = await setup();
    const valorant = (await game(ctx, 'valorant'))!.id as string;
    const zula = (await game(ctx, 'zula'))!.id as string;
    const EPIN = id('digital.epin');
    const image = (key: string) => ({ data: { imageKey: `public/catalog/${key}` } });
    await ctx.dbs.BG.attributeOption.update({ where: { id: valorant }, ...image('bg') });
    await ctx.dbs.BG.attributeOption.update({ where: { id: zula }, ...image('bg') });
    await ctx.dbs.TR.attributeOption.update({ where: { id: zula }, ...image('tr') });
    await ctx.dbs.BG.category.update({ where: { id: EPIN }, ...image('bg') });
    await ctx.admin.syncToMarket('TR', id('digital'), 'BG', actor, meta);
    const imageOf = async (option: string) =>
      (await ctx.dbs.BG.attributeOption.findUnique({ where: { id: option } }))!.imageKey;
    expect(await imageOf(valorant)).toBe('public/catalog/bg');
    expect(await imageOf(zula)).toBe('public/catalog/tr');
    expect((await ctx.dbs.BG.category.findUnique({ where: { id: EPIN } }))!.imageKey).toBe(
      'public/catalog/bg',
    );
  });

  it('açıklama üç dilde yazılır, boş metin kaldırır; listede görünür', async () => {
    const ctx = await setup();
    const option = (await game(ctx, 'valorant'))!.id as string;
    const listed = async () =>
      (await ctx.admin.listOptions('TR', GAME)).find((o) => o.id === option)!.descriptions;
    expect(await listed()).toEqual({});
    await ctx.admin.updateOption(
      'TR',
      option,
      { descriptions: { tr: 'Taktik nişancı', bg: 'Тактически шутър', en: 'Tactical shooter' } },
      actor,
      meta,
    );
    expect(await listed()).toEqual({
      tr: 'Taktik nişancı',
      bg: 'Тактически шутър',
      en: 'Tactical shooter',
    });
    await ctx.admin.updateOption('TR', option, { descriptions: { en: '' } }, actor, meta);
    expect((await listed()).en).toBe('');
    expect(optionUpdateSchema.safeParse({ descriptions: { tr: 'x'.repeat(301) } }).success).toBe(
      false,
    );
    expect(optionUpdateSchema.safeParse({ descriptions: { tr: '' } }).success).toBe(true);
  });
});
