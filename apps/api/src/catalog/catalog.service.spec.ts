import { BODY_PARTS } from '@argus/config';
import { seededCatalog } from '../../test/catalog-helpers.js';
import { rejection } from '../../test/kyc-helpers.js';
import { stableId } from './seed/stable-id.js';

const t = (tr: string, bg: string, en: string) => ({ tr, bg, en });
const CARS = stableId('category:vehicles.cars');

describe('CatalogSeeder', () => {
  it('tam katalog iki markete; tekrarı bir şey eklemez, denetim kaydı yazar', async () => {
    const { dbs, seeder, seeded } = await seededCatalog();
    expect(seeded.BG.attributes).toBe(seeded.TR.attributes + 2);
    await expect(seeder.seed('TR')).resolves.toEqual({ categories: 0, attributes: 0, options: 0 });
    expect(await dbs.TR.auditLog.count({ where: { action: 'catalog.seeded' } })).toBe(2);
    const cars = await dbs.BG.category.findUnique({ where: { id: CARS } });
    expect(cars).toMatchObject({ depth: 1, path: `/${stableId('category:vehicles')}/${CARS}/` });
    const model = await dbs.TR.attributeDefinition.findUnique({
      where: { id: stableId('attribute:vehicles.cars:model') },
    });
    // Formda üst kategorinin alanları önce: derinlik × 100 + sıra.
    expect(model).toMatchObject({ dependsOn: 'brand', sortOrder: 101 });
  });

  it('aynı adlı kategoriler üst kategorinin adıyla, sonra sayıyla ayrışır', async () => {
    const child = (key: string) => ({ key, name: t('Diğer', 'Други', 'Other') });
    const { dbs } = await seededCatalog([
      {
        key: 'a',
        name: t('A', 'А', 'A'),
        listingType: 'PHYSICAL',
        children: [child('a.other'), child('a.other2'), child('a.other3')],
      },
    ]);
    const slugs = await dbs.TR.categorySlug.findMany({ where: { locale: 'bg' } });
    expect(slugs.map((s) => s.slug).sort()).toEqual(['a', 'a-drugi', 'drugi', 'drugi-2']);
  });

  it('eksik üst seçenek ve ilan tipsiz kök hata verir', async () => {
    await expect(
      seededCatalog([
        {
          key: 'x',
          name: t('X', 'X', 'X'),
          listingType: 'PHYSICAL',
          attributes: [
            { key: 'p', type: 'SELECT', name: t('P', 'P', 'P'), options: [] },
            {
              key: 'c',
              type: 'SELECT',
              name: t('C', 'C', 'C'),
              dependsOn: 'p',
              options: [{ value: 'c1', label: t('1', '1', '1'), parent: 'missing' }],
            },
          ],
        },
      ]),
    ).rejects.toThrow('Üst seçenek yok: x.c=c1');
    await expect(seededCatalog([{ key: 'y', name: t('Y', 'Y', 'Y') }])).rejects.toThrow(
      'Kök kategoride ilan tipi yok: y',
    );
  });

  it('adı slug üretmeyen kategori kimlikten adres alır', async () => {
    const { dbs } = await seededCatalog([
      { key: 'sym', name: t('—', '—', '—'), listingType: 'SERVICE' },
    ]);
    const slug = await dbs.TR.categorySlug.findFirst({ where: { locale: 'tr' } });
    expect(slug?.slug).toBe(stableId('category:sym').slice(0, 8));
  });
});

describe('CatalogService', () => {
  type Node = { key: string; name: string; slug: string; children: Node[] };
  const find = (nodes: Node[], key: string): Node | undefined =>
    nodes.find((n) => n.key === key) ??
    nodes.map((n) => find(n.children, key)).find((n) => n !== undefined);

  it('ağaç dile göre; kapalı kategori ve alt ağacı gizli; önbellek ve temizleme', async () => {
    const { dbs, catalog } = await seededCatalog();
    await dbs.TR.category.updateMany({
      where: { key: 'digital.gameAccount' },
      data: { enabled: false },
    });
    const tr = (await catalog.tree('TR', 'tr')) as Node[];
    expect(find(tr, 'vehicles.cars')).toMatchObject({ name: 'Otomobil', slug: 'otomobil' });
    expect(find(tr, 'digital.gameAccount')).toBeUndefined();
    const bg = (await catalog.tree('BG', 'bg')) as Node[];
    expect(find(bg, 'vehicles.cars')).toMatchObject({ name: 'Автомобили', slug: 'avtomobili' });

    const spy = vi.spyOn(dbs.TR.category, 'findMany');
    await dbs.TR.category.updateMany({ where: { key: 'vehicles' }, data: { enabled: false } });
    await catalog.tree('TR', 'tr');
    expect(spy).not.toHaveBeenCalled();
    catalog.invalidate('TR');
    const hidden = (await catalog.tree('TR', 'tr')) as Node[];
    expect(find(hidden, 'vehicles')).toBeUndefined();
    expect(find(hidden, 'vehicles.cars')).toBeUndefined();
  });

  it('çevirisi olmayan dil market diline, o da yoksa anahtara düşer', async () => {
    const { dbs, catalog } = await seededCatalog();
    await dbs.BG.translation.updateMany({
      where: { entity: 'CATEGORY', entityId: CARS, locale: 'en' },
      data: { value: '' },
    });
    const bg = (await catalog.tree('BG', 'en')) as Node[];
    expect(find(bg, 'vehicles.cars')?.name).toBe('Автомобили');
    dbs.TR.translation.rows = dbs.TR.translation.rows.filter((r) => r.entityId !== CARS);
    dbs.TR.categorySlug.rows = dbs.TR.categorySlug.rows.filter((r) => r.categoryId !== CARS);
    catalog.invalidate('TR');
    const tr = (await catalog.tree('TR', 'tr')) as Node[];
    expect(find(tr, 'vehicles.cars')).toMatchObject({ name: 'vehicles.cars', slug: CARS });
  });

  it('adres parçasıyla sayfa; görünmeyen kategori bulunmaz', async () => {
    const { dbs, catalog } = await seededCatalog();
    const page = await catalog.bySlug('TR', 'en', 'cars');
    expect(page).toMatchObject({
      id: CARS,
      name: 'Cars',
      breadcrumb: [{ key: 'vehicles', name: 'Vehicles' }, { name: 'Cars' }],
      slugs: { tr: 'otomobil', bg: 'avtomobili', en: 'cars' },
      paths: {
        tr: ['vasita', 'otomobil'],
        bg: ['prevozni-sredstva', 'avtomobili'],
        en: ['vehicles', 'cars'],
      },
    });
    const vehicles = await catalog.bySlug('TR', 'tr', 'vasita');
    expect(vehicles.children.map((c) => c.slug)).toEqual([
      'otomobil',
      'motosiklet',
      'ticari-araclar',
    ]);
    await dbs.TR.category.updateMany({
      where: { key: 'digital.gameAccount' },
      data: { enabled: false },
    });
    catalog.invalidate('TR');
    for (const slug of ['nope', 'oyun-hesabi']) {
      expect((await rejection(catalog.bySlug('TR', 'tr', slug))).key).toBe(
        'catalog.errors.categoryNotFound',
      );
    }
  });

  it('site haritası: görünür kategoriler ve dillere göre kökten yolları', async () => {
    const { catalog } = await seededCatalog();
    const entries = await catalog.sitemap('TR');
    expect(entries.find((e) => e.id === CARS)?.paths).toEqual({
      tr: ['vasita', 'otomobil'],
      bg: ['prevozni-sredstva', 'avtomobili'],
      en: ['vehicles', 'cars'],
    });
    const vehicles = (await catalog.tree('TR', 'tr')).find((n) => n.key === 'vehicles')!;
    expect(entries.find((e) => e.id === vehicles.id)?.paths.tr).toEqual(['vasita']);
    expect(entries.length).toBeGreaterThan(10);
  });

  it('ilan alanları: çoklu seçimde bütün seçenekler etiketiyle (donanım ızgarası)', async () => {
    const { catalog } = await seededCatalog();
    const shown = await catalog.displayAttributes('TR', 'tr', CARS, {
      brand: 'bmw',
      equipment: ['abs', 'sunroof'],
    });
    const equipment = shown.find((a) => a.key === 'equipment')!;
    expect(equipment.label).toBe('ABS, Sunroof');
    expect(equipment.options).toHaveLength(16);
    expect(equipment.options![2]).toEqual({ value: 'airbags', label: 'Hava yastıkları' });
    expect(shown.find((a) => a.key === 'brand')).not.toHaveProperty('options');
  });

  it('form şeması ve bağımlı seçenekler', async () => {
    const { dbs, catalog } = await seededCatalog();
    const schema = await catalog.publicSchema('BG', 'bg', CARS);
    expect(schema.attributes.map((a) => a.key)).toEqual([
      'year',
      'km',
      'fuel',
      'color',
      'damageRecord',
      'vignette',
      'registered',
      'brand',
      'model',
      'gear',
      'body',
      'equipment',
      ...BODY_PARTS.map((p) => p.key),
    ]);
    expect(schema.attributes.find((a) => a.key === 'km')).toMatchObject({
      name: 'Пробег',
      unit: 'km',
      hint: null,
    });
    await expect(catalog.dependentOptions('TR', 'tr', CARS, 'model', 'bmw')).resolves.toEqual([
      { value: 'bmw-3-series', label: '3 Series' },
      { value: 'bmw-5-series', label: '5 Series' },
      { value: 'bmw-x3', label: 'X3' },
    ]);
    for (const [key, parent] of [
      ['brand', 'bmw'],
      ['model', 'tesla'],
      ['nope', 'bmw'],
    ] as const) {
      expect((await rejection(catalog.dependentOptions('TR', 'tr', CARS, key, parent))).key).toBe(
        'catalog.errors.attributeNotFound',
      );
    }
    // Kapalı kategori bulunamaz (tohumda kapalı kategori yok: testte kapatılır).
    await dbs.TR.category.updateMany({
      where: { key: 'digital.gameAccount' },
      data: { enabled: false },
    });
    catalog.invalidate('TR');
    for (const id of ['x', stableId('category:digital.gameAccount')]) {
      expect((await rejection(catalog.publicSchema('TR', 'tr', id))).key).toBe(
        'catalog.errors.categoryNotFound',
      );
    }
  });

  it('arama süzgeçleri: süzülebilir alanlar, sayım etiketleri ve alt kategoriler', async () => {
    const { catalog } = await seededCatalog();
    const facets = await catalog.facetSchema('TR', 'tr', CARS);
    const keys = facets.attributes.map((a) => a.key);
    expect(keys).toEqual(expect.arrayContaining(['year', 'km', 'brand', 'model']));
    expect(facets.attributes.find((a) => a.key === 'km')).toMatchObject({
      type: 'NUMBER',
      unit: 'km',
    });
    expect(facets.attributes.find((a) => a.key === 'model')?.dependsOn).toBe('brand');
    const labels = await facets.labels(
      new Map([
        ['brand', ['bmw', 'nope']],
        ['model', ['bmw-x3']],
        ['unknown', ['x']],
      ]),
    );
    expect(labels.get('brand')).toEqual(new Map([['bmw', 'BMW']]));
    expect(labels.get('model')).toEqual(new Map([['bmw-x3', 'X3']]));
    expect(labels.has('unknown')).toBe(false);
    expect((await rejection(catalog.facetSchema('TR', 'tr', 'x'))).key).toBe(
      'catalog.errors.categoryNotFound',
    );

    const roots = await catalog.children('TR', 'tr', null);
    expect(roots.map((r) => r.id)).toContain(stableId('category:vehicles'));
    const vehicles = await catalog.children('TR', 'tr', stableId('category:vehicles'));
    expect(vehicles).toContainEqual({ id: CARS, name: 'Otomobil', slug: 'otomobil' });
  });

  it('ilan değerlerini doğrular', async () => {
    const { catalog } = await seededCatalog();
    const epin = stableId('category:digital.epin');
    await expect(
      catalog.validate('TR', epin, {
        deliveryType: 'instant',
        game: 'valorant',
        denomination: 'x',
      }),
    ).resolves.toMatchObject({ ok: true, values: { game: 'valorant' } });
    await expect(catalog.validate('TR', epin, {})).resolves.toMatchObject({ ok: false });
  });
});
