import { BODY_PARTS } from '@argus/config';
import { generate } from 'otplib';
import request from 'supertest';
import { CatalogService } from '../src/catalog/catalog.service.js';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { PASSWORD, signedUp } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/** Faz 2a uçtan uca: katalog tohumu, herkese açık ağaç/şema, personel yetkisi ve yönetim. */
const TR = 'tr.localhost';
const BG = 'bg.localhost';
const CARS = stableId('category:vehicles.cars');
const VEHICLES = stableId('category:vehicles');

let h: Harness;
const http = () => request(h.app.getHttpServer());
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

async function resetCatalog() {
  for (const market of ['TR', 'BG'] as const) {
    await h.databases
      .db(market)
      .$executeRawUnsafe(
        'TRUNCATE "Translation", "AttributeOption", "AttributeDefinition", "CategorySlug", "Category" CASCADE',
      );
  }
  const seeder = h.app.get(CatalogSeeder);
  return { tr: await seeder.seed('TR'), bg: await seeder.seed('BG') };
}

let seeded: Awaited<ReturnType<typeof resetCatalog>>;

beforeAll(async () => {
  h = await createHarness();
  seeded = await resetCatalog();
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
});

interface Node {
  id: string;
  key: string;
  name: string;
  slug: string;
  children: Node[];
}
const find = (nodes: Node[], key: string): Node | undefined => {
  for (const node of nodes) {
    if (node.key === key) return node;
    const hit = find(node.children, key);
    if (hit) return hit;
  }
  return undefined;
};

describe('katalog tohumu', () => {
  it('iki markete aynı kimliklerle yüklenir; tekrar çalıştırmak bir şey eklemez', async () => {
    expect(seeded.tr.categories).toBeGreaterThan(30);
    expect(seeded.tr.options).toBeGreaterThan(100);
    // Markete özgü alanlar: TR'de tapu durumu, BG'de vinyet, tescil, Akt 16.
    expect(seeded.bg.attributes).toBe(seeded.tr.attributes + 3);
    const again = await h.app.get(CatalogSeeder).seed('TR');
    expect(again).toEqual({ categories: 0, attributes: 0, options: 0 });
    for (const market of ['TR', 'BG'] as const) {
      const cars = await h.databases.db(market).category.findUnique({ where: { id: CARS } });
      expect(cars).toMatchObject({ key: 'vehicles.cars', parentId: VEHICLES, depth: 1 });
    }
  });
});

describe('listeye sonradan eklenen seçenek', () => {
  it('yerini alır; liste değişmediyse personelin sırası korunur', async () => {
    const db = h.databases.db('TR');
    const attributeId = stableId('attribute:vehicles.cars:brand');
    const values = async () =>
      (
        await db.attributeOption.findMany({
          where: { attributeId },
          orderBy: [{ sortOrder: 'asc' }, { value: 'asc' }],
          select: { value: true },
        })
      ).map((option) => option.value);
    const seedOrder = await values();
    const seeder = h.app.get(CatalogSeeder);

    await db.attributeOption.update({
      where: { attributeId_value: { attributeId, value: 'volvo' } },
      data: { sortOrder: -1 },
    });
    await seeder.seed('TR');
    expect((await values())[0]).toBe('volvo');

    // Eski, kısa listeyle kurulmuş veritabanı: sıra numaraları yeni listeninkinden farklıdır.
    await db.attributeOption.deleteMany({ where: { attributeId, value: 'karsan' } });
    await db.attributeOption.updateMany({ where: { attributeId }, data: { sortOrder: 5000 } });
    expect(await seeder.seed('TR')).toMatchObject({ options: 1 });
    expect(await values()).toEqual(seedOrder);
  });
});

describe('herkese açık katalog', () => {
  it('TR ağacı Türkçe; hukuki inceleme bekleyen oyun hesabı kategorisi gizli', async () => {
    const res = await http().get('/v1/categories').set('Host', TR).expect(200);
    const tree = res.body as Node[];
    expect(tree.map((n) => n.key)).toEqual([
      'vehicles',
      'realEstate',
      'secondHand',
      'fashion',
      'parts',
      'machinery',
      'services',
      'animals',
      'lessons',
      'jobs',
      'digital',
      'cosmetics',
      'supermarket',
    ]);
    expect(find(tree, 'vehicles.cars')).toMatchObject({ name: 'Otomobil', slug: 'otomobil' });
    expect(find(tree, 'digital.epin')).toBeDefined();
    // Hesap satışı açık (Faz 6d); kapalı kategori gizliliği birim testinde.
    expect(find(tree, 'digital.gameAccount')).toBeDefined();
  });

  it('BG ağacı Bulgarca ve Latin harfli adreslerle; Türkçe arayüz de seçilebilir', async () => {
    const bg = await http().get('/v1/categories').set('Host', BG).expect(200);
    expect(find(bg.body, 'vehicles.cars')).toMatchObject({
      id: CARS,
      name: 'Автомобили',
      slug: 'avtomobili',
    });
    const tr = await http()
      .get('/v1/categories')
      .set('Host', BG)
      .set('X-Argus-Locale', 'tr')
      .expect(200);
    expect(find(tr.body, 'vehicles.cars')).toMatchObject({ name: 'Otomobil', slug: 'otomobil' });
  });

  it('adres parçasıyla kategori: breadcrumb, alt kategoriler, diğer dillerdeki adresler', async () => {
    const res = await http().get('/v1/categories/slug/avtomobili').set('Host', BG).expect(200);
    expect(res.body).toMatchObject({
      id: CARS,
      name: 'Автомобили',
      listingType: 'VEHICLE',
      breadcrumb: [
        { id: VEHICLES, name: 'Превозни средства', slug: 'prevozni-sredstva' },
        { id: CARS, name: 'Автомобили', slug: 'avtomobili' },
      ],
      children: [],
      slugs: { tr: 'otomobil', bg: 'avtomobili', en: 'cars' },
    });
    const housing = await http().get('/v1/categories/slug/konut').set('Host', TR).expect(200);
    expect(housing.body.children.map((c: { slug: string }) => c.slug)).toEqual([
      'satilik',
      'kiralik',
    ]);
    // Başka dilin adresi bu dilde bulunmaz; geçersiz karakterler doğrudan 404.
    await http().get('/v1/categories/slug/avtomobili').set('Host', TR).expect(404);
    await http().get('/v1/categories/slug/AB%20C').set('Host', TR).expect(404);
  });

  it('ilan formu şeması: miras alınan alanlar, markete özgü alanlar, bağımlı seçim', async () => {
    const tr = await http().get(`/v1/categories/${CARS}/attributes`).set('Host', TR).expect(200);
    const keys = (body: { attributes: { key: string }[] }) => body.attributes.map((a) => a.key);
    expect(keys(tr.body)).toEqual([
      'year',
      'km',
      'fuel',
      'color',
      'damageRecord',
      'brand',
      'series',
      'model',
      'gear',
      'body',
      'powerHp',
      'engineCc',
      'equipment',
      ...BODY_PARTS.map((p) => p.key),
    ]);
    const attrs = new Map(tr.body.attributes.map((a: { key: string }) => [a.key, a]));
    expect(attrs.get('km')).toMatchObject({
      name: 'Kilometre',
      unit: 'km',
      min: 0,
      required: true,
    });
    expect(attrs.get('series')).toMatchObject({ dependsOn: 'brand', options: [] });
    expect(attrs.get('model')).toMatchObject({
      dependsOn: 'series',
      required: false,
      options: [],
    });
    expect(attrs.get('brand')).toMatchObject({
      options: expect.arrayContaining([{ value: 'renault', label: 'Renault' }]),
    });

    const bg = await http().get(`/v1/categories/${CARS}/attributes`).set('Host', BG).expect(200);
    expect(keys(bg.body)).toEqual(expect.arrayContaining(['vignette', 'registered']));
    expect(bg.body.attributes.find((a: { key: string }) => a.key === 'fuel').name).toBe('Гориво');

    const series = await http()
      .get(`/v1/categories/${CARS}/attributes/series/options?parent=renault`)
      .set('Host', TR)
      .expect(200);
    expect(series.body.length).toBeGreaterThan(50);
    expect(series.body).toEqual(
      expect.arrayContaining([
        { value: 'renault-clio', label: 'Clio' },
        { value: 'renault-megane', label: 'Megane' },
        { value: 'renault-captur', label: 'Captur' },
      ]),
    );
    expect(series.body.at(-1)).toEqual({ value: 'renault-other', label: 'Diğer' });
    // Arazi/SUV otomobilin listesini kullanır; model serinin altından gelir.
    const suv = stableId('category:vehicles.suv');
    const models = await http()
      .get(`/v1/categories/${suv}/attributes/model/options?parent=bmw-x5`)
      .set('Host', BG)
      .expect(200);
    expect(models.body).toContainEqual({ value: 'bmw-x5-xdrive30d', label: 'xDrive30d' });
    await http()
      .get(`/v1/categories/${CARS}/attributes/series/options?parent=nope`)
      .set('Host', TR)
      .expect(404);
    await http().get(`/v1/categories/${CARS}/attributes/model/options`).set('Host', TR).expect(404);
    await http().get('/v1/categories/not-a-uuid/attributes').set('Host', TR).expect(404);
  });

  it('ilan değerleri şemayla doğrulanır (seri markaya, model seriye ait olmalı)', async () => {
    const catalog = h.app.get(CatalogService);
    const car = {
      year: 2019,
      km: '85000',
      fuel: 'diesel',
      brand: 'renault',
      series: 'renault-clio',
      gear: 'manual',
    };
    await expect(catalog.validate('TR', CARS, car)).resolves.toMatchObject({
      ok: true,
      values: { km: 85000, series: 'renault-clio' },
    });
    await expect(
      catalog.validate('TR', CARS, { ...car, series: 'fiat-egea', vignette: true }),
    ).resolves.toEqual({
      ok: false,
      issues: expect.arrayContaining([
        { field: 'attributes.series', code: 'invalid_value' },
        { field: 'attributes.vignette', code: 'unrecognized_keys' },
      ]),
    });
    await expect(catalog.validate('BG', CARS, { ...car, vignette: 'true' })).resolves.toMatchObject(
      { ok: true, values: { vignette: true } },
    );
  });
});

describe('personel yetkisi', () => {
  /** Kayıt, TOTP, rol ve 2FA ile yeni oturum. `plain` ikinci adımsız ilk oturumdur. */
  async function staff(
    email: string,
    roles: ('CATALOG_ADMIN' | 'MODERATOR' | 'ADMIN')[],
    markets: ('TR' | 'BG')[],
  ) {
    const plain = await signedUp(h, TR, email);
    const setup = await http()
      .post('/v1/me/2fa/totp/setup')
      .set(bearer(plain.accessToken))
      .expect(200);
    const enabled = await http()
      .post('/v1/me/2fa/totp/enable')
      .set(bearer(plain.accessToken))
      .send({ code: await generate({ secret: setup.body.secret }) })
      .expect(200);
    await h.databases.db('TR').user.update({
      where: { id: plain.user.id.replace(/^[a-z]{2}_/, '') },
      data: { staffRoles: roles, staffMarkets: markets },
    });
    const first = await http()
      .post('/v1/auth/login')
      .set('Host', TR)
      .send({ email, password: PASSWORD })
      .expect(200);
    const second = await http()
      .post('/v1/auth/login/mfa')
      .send({ mfaToken: first.body.mfaToken, code: enabled.body.recoveryCodes[0] })
      .expect(200);
    return { token: second.body.accessToken as string, plain: plain.accessToken };
  }

  it('rol, ikinci adımlı oturum ve market yetkisi gerekir', async () => {
    const user = await signedUp(h, TR, 'user@example.com');
    const forbidden = await http()
      .get('/v1/admin/tr/catalog/categories')
      .set(bearer(user.accessToken))
      .expect(403);
    expect(forbidden.body.code).toBe('staff.errors.forbidden');
    await http().get('/v1/admin/tr/catalog/categories').expect(401);

    const moderator = await staff('mod@example.com', ['MODERATOR'], ['TR']);
    await http().get('/v1/admin/tr/catalog/categories').set(bearer(moderator.token)).expect(403);

    const admin = await staff('cat@example.com', ['CATALOG_ADMIN'], ['TR']);
    const no2fa = await http()
      .get('/v1/admin/tr/catalog/categories')
      .set(bearer(admin.plain))
      .expect(403);
    expect(no2fa.body.code).toBe('staff.errors.secondFactorRequired');
    const list = await http()
      .get('/v1/admin/tr/catalog/categories')
      .set(bearer(admin.token))
      .expect(200);
    expect(list.body.find((c: { id: string }) => c.id === CARS)).toMatchObject({
      key: 'vehicles.cars',
      names: { tr: 'Otomobil', bg: 'Автомобили', en: 'Cars' },
      slugs: { tr: 'otomobil', bg: 'avtomobili', en: 'cars' },
      attributeCount: 21,
    });
    const otherMarket = await http()
      .get('/v1/admin/bg/catalog/categories')
      .set(bearer(admin.token))
      .expect(403);
    expect(otherMarket.body.code).toBe('staff.errors.marketForbidden');
    await http().get('/v1/admin/xx/catalog/categories').set(bearer(admin.token)).expect(404);

    // Yetki her istekte okunur: geri alınınca hemen düşer.
    await h.databases.db('TR').user.updateMany({ data: { staffRoles: [] } });
    await http().get('/v1/admin/tr/catalog/categories').set(bearer(admin.token)).expect(403);
  });

  describe('katalog yönetimi', () => {
    let token: string;
    const admin = (path: string, market = 'tr') => `/v1/admin/${market}/catalog${path}`;

    beforeEach(async () => {
      ({ token } = await staff('cat@example.com', ['CATALOG_ADMIN'], ['TR', 'BG']));
    });

    it('kod değişmeden yeni kategori ve alan formda görünür; arşivlenince kaybolur', async () => {
      const created = await http()
        .post(admin('/categories'))
        .set(bearer(token))
        .send({
          key: 'vehicles.trailers',
          parentId: VEHICLES,
          sortOrder: 9,
          names: { tr: 'Römork', bg: 'Ремаркета', en: 'Trailers' },
        })
        .expect(201);
      const id = created.body.id as string;
      const attribute = await http()
        .post(admin(`/categories/${id}/attributes`))
        .set(bearer(token))
        .send({
          key: 'beds',
          type: 'NUMBER',
          required: true,
          min: 1,
          max: 12,
          names: { tr: 'Yatak sayısı', bg: 'Брой легла', en: 'Berths' },
        })
        .expect(201);

      // Yalnızca TR marketine eklendi; Bulgarca arayüzde Latin harfli adresle bulunur.
      const page = await http()
        .get('/v1/categories/slug/remarketa')
        .set('Host', TR)
        .set('X-Argus-Locale', 'bg')
        .expect(200);
      expect(page.body).toMatchObject({
        id,
        listingType: 'VEHICLE',
        breadcrumb: [{ id: VEHICLES }, { id, name: 'Ремаркета' }],
        slugs: { tr: 'romork', bg: 'remarketa', en: 'trailers' },
      });
      const schema = await http()
        .get(`/v1/categories/${id}/attributes`)
        .set('Host', TR)
        .expect(200);
      expect(schema.body.attributes.map((a: { key: string }) => a.key)).toContain('beds');
      expect(schema.body.attributes.find((a: { key: string }) => a.key === 'year')).toBeDefined();

      const listed = await http()
        .get(admin(`/categories/${id}/attributes`))
        .set(bearer(token))
        .expect(200);
      expect(listed.body.find((a: { key: string }) => a.key === 'beds')).toMatchObject({
        inherited: false,
        names: { tr: 'Yatak sayısı' },
      });
      expect(listed.body.find((a: { key: string }) => a.key === 'km')).toMatchObject({
        inherited: true,
      });

      await http()
        .post(admin('/categories'))
        .set(bearer(token))
        .send({ key: 'vehicles.trailers', names: { tr: 'X', bg: 'X', en: 'X' } })
        .expect(409);
      await http()
        .delete(admin(`/attributes/${attribute.body.id}`))
        .set(bearer(token))
        .expect(204);
      const after = await http().get(`/v1/categories/${id}/attributes`).set('Host', TR).expect(200);
      expect(after.body.attributes.map((a: { key: string }) => a.key)).not.toContain('beds');

      await http()
        .delete(admin(`/categories/${id}`))
        .set(bearer(token))
        .expect(204);
      await http().get('/v1/categories/slug/romork').set('Host', TR).expect(404);
      const audit = await h.databases
        .db('TR')
        .auditLog.findMany({ where: { targetId: id }, select: { action: true } });
      expect(audit.map((a) => a.action)).toEqual(
        expect.arrayContaining(['catalog.category_created', 'catalog.category_archived']),
      );
    });

    it('alan kuralları: bağımlılık yalnızca seçim alanına, aralık tutarlı, anahtar tekil', async () => {
      const path = admin(`/categories/${CARS}/attributes`);
      const names = { tr: 'A', bg: 'A', en: 'A' };
      const bad = await http()
        .post(path)
        .set(bearer(token))
        .send({ key: 'trim', type: 'SELECT', dependsOn: 'km', names })
        .expect(400);
      expect(bad.body.code).toBe('catalog.errors.invalidDependsOn');
      const range = await http()
        .post(path)
        .set(bearer(token))
        .send({ key: 'seats', type: 'NUMBER', min: 9, max: 2, names })
        .expect(400);
      expect(range.body.code).toBe('catalog.errors.invalidRange');
      await http()
        .post(path)
        .set(bearer(token))
        .send({ key: 'brand', type: 'TEXT', names })
        .expect(409);
    });

    it('CSV ile bağımlı seçenek yükleme; hatalı satır numarasıyla reddedilir', async () => {
      const series = stableId('attribute:vehicles.cars:series');
      const csv = [
        'value,parent,tr,bg,en',
        'renault-niagara,renault,Niagara,Niagara,Niagara',
        'renault-clio,renault,Clio V,Clio V,Clio V',
      ].join('\n');
      const ok = await http()
        .post(admin(`/attributes/${series}/options/import`))
        .set(bearer(token))
        .send({ csv })
        .expect(200);
      expect(ok.body).toEqual({ created: 1, updated: 1 });
      const models = await http()
        .get(`/v1/categories/${CARS}/attributes/series/options?parent=renault`)
        .set('Host', TR)
        .expect(200);
      expect(models.body).toEqual(
        expect.arrayContaining([
          { value: 'renault-niagara', label: 'Niagara' },
          { value: 'renault-clio', label: 'Clio V' },
        ]),
      );

      const bad = await http()
        .post(admin(`/attributes/${series}/options/import`))
        .set(bearer(token))
        .send({ csv: 'value,parent,tr,bg,en\nx-1,renault,X,X,X\nBAD VALUE,renault,Y,Y,Y' })
        .expect(400);
      expect(bad.body).toMatchObject({ code: 'catalog.errors.invalidCsv' });
      expect(bad.body.message).toContain('3');
      const orphan = await http()
        .post(admin(`/attributes/${series}/options/import`))
        .set(bearer(token))
        .send({ csv: 'value,parent,tr,bg,en\nnope-3,nope,3,3,3' })
        .expect(400);
      expect(orphan.body.code).toBe('catalog.errors.parentOptionRequired');
      // Tümü tek işlem: hatalı yüklemeden hiçbir satır kalmaz.
      const stray = await h.databases
        .db('TR')
        .attributeOption.count({ where: { value: { in: ['x-1', 'nope-3'] } } });
      expect(stray).toBe(0);
    });

    it('kategori taşıma alt ağacı günceller; döngü reddedilir', async () => {
      const housing = stableId('category:realEstate.housing');
      const sale = stableId('category:realEstate.housing.sale');
      const loop = await http()
        .patch(admin(`/categories/${housing}`))
        .set(bearer(token))
        .send({ parentId: sale })
        .expect(400);
      expect(loop.body.code).toBe('catalog.errors.invalidParent');

      await http()
        .patch(admin(`/categories/${housing}`))
        .set(bearer(token))
        .send({ parentId: null })
        .expect(204);
      const moved = await h.databases
        .db('TR')
        .category.findUnique({ where: { id: sale }, select: { path: true, depth: true } });
      expect(moved).toEqual({ path: `/${housing}/${sale}/`, depth: 1 });
      await http()
        .patch(admin(`/categories/${housing}`))
        .set(bearer(token))
        .send({ parentId: stableId('category:realEstate') })
        .expect(204);
      const back = await h.databases
        .db('TR')
        .category.findUnique({ where: { id: sale }, select: { depth: true } });
      expect(back?.depth).toBe(2);
    });

    it('diğer markete aynı kimliklerle kopyalama; hedefte görünürlük korunur', async () => {
      const created = await http()
        .post(admin('/categories'))
        .set(bearer(token))
        .send({
          key: 'digital.vouchers',
          parentId: stableId('category:digital'),
          names: { tr: 'Kupon', bg: 'Ваучери', en: 'Vouchers' },
        })
        .expect(201);
      const id = created.body.id as string;
      await http()
        .post(admin(`/categories/${id}/attributes`))
        .set(bearer(token))
        .send({
          key: 'store',
          type: 'SELECT',
          names: { tr: 'Mağaza', bg: 'Магазин', en: 'Store' },
        })
        .expect(201);
      const attribute = (
        await http()
          .get(admin(`/categories/${id}/attributes`))
          .set(bearer(token))
          .expect(200)
      ).body.find((a: { key: string }) => a.key === 'store');
      await http()
        .post(admin(`/attributes/${attribute.id}/options`))
        .set(bearer(token))
        .send({ value: 'amazon', labels: { tr: 'Amazon', bg: 'Amazon', en: 'Amazon' } })
        .expect(201);

      await http().get('/v1/categories/slug/vaucheri').set('Host', BG).expect(404);
      const same = await http()
        .post(admin(`/categories/${id}/sync`))
        .set(bearer(token))
        .send({ targetMarket: 'TR' })
        .expect(400);
      expect(same.body.code).toBe('catalog.errors.sameMarket');
      const synced = await http()
        .post(admin(`/categories/${id}/sync`))
        .set(bearer(token))
        .send({ targetMarket: 'BG' })
        .expect(200);
      expect(synced.body).toEqual({ categories: 1, attributes: 1, options: 1 });
      const bg = await http().get('/v1/categories/slug/vaucheri').set('Host', BG).expect(200);
      expect(bg.body).toMatchObject({ id, name: 'Ваучери' });
      const schema = await http()
        .get(`/v1/categories/${id}/attributes`)
        .set('Host', BG)
        .expect(200);
      expect(schema.body.attributes.find((a: { key: string }) => a.key === 'store')).toMatchObject({
        name: 'Магазин',
        options: [{ value: 'amazon', label: 'Amazon' }],
      });

      // BG'de gizlenen kategori yeniden kopyalamada gizli kalır.
      await http()
        .patch(admin(`/categories/${id}`, 'bg'))
        .set(bearer(token))
        .send({ enabled: false })
        .expect(204);
      await http()
        .post(admin(`/categories/${id}/sync`))
        .set(bearer(token))
        .send({ targetMarket: 'BG' })
        .expect(200);
      await http().get('/v1/categories/slug/vaucheri').set('Host', BG).expect(404);
      const audit = await h.databases
        .db('BG')
        .auditLog.findFirst({ where: { action: 'catalog.synced' } });
      expect(audit?.metadata).toMatchObject({ source: 'TR', actorMarket: 'TR' });
    });

    it('hedef markete yetkisi olmayan kopyalayamaz', async () => {
      await h.databases.db('TR').user.updateMany({ data: { staffMarkets: ['TR'] } });
      const res = await http()
        .post(admin(`/categories/${CARS}/sync`))
        .set(bearer(token))
        .send({ targetMarket: 'BG' })
        .expect(403);
      expect(res.body.code).toBe('staff.errors.marketForbidden');
    });
  });
});
