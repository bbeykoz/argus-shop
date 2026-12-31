import { randomUUID } from 'node:crypto';
import { authFor, rejection, USER_ID } from '../../test/kyc-helpers.js';
import { testEnv } from '../test-env.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import { OrdersService } from '../orders/orders.service.js';
import type { PlacesService } from '../places/places.service.js';
import { AddressesController } from './addresses.controller.js';
import { MAX_SAVED_ADDRESSES, savedAddressSchema } from './addresses.schemas.js';
import { AddressesService } from './addresses.service.js';

const PLACE = '0193a5b2-7c1e-7f00-8a00-000000000001';
const REGION = '0193a5b2-7c1e-7f00-8a00-000000000002';
const user = authFor('TR');
const pii = new PiiCrypto(testEnv());

interface Row {
  id: string;
  userId: string;
  label: string | null;
  dataEnc: string;
  isDefault: boolean;
  createdAt: Date;
}

function setup() {
  let rows: Row[] = [];
  let tick = 0;
  const table = {
    findMany: vi.fn(async () =>
      rows.toSorted(
        (a, b) =>
          Number(b.isDefault) - Number(a.isDefault) ||
          b.createdAt.getTime() - a.createdAt.getTime(),
      ),
    ),
    findFirst: vi.fn(
      async ({ where }: { where: { id: string; userId: string } }) =>
        rows.find((r) => r.id === where.id && r.userId === where.userId) ?? null,
    ),
    create: vi.fn(async ({ data }: { data: Omit<Row, 'id' | 'createdAt'> }) => {
      const row = { ...data, id: randomUUID(), createdAt: new Date(++tick) };
      rows.push(row);
      return row;
    }),
    update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<Row> }) => {
      const row = rows.find((r) => r.id === where.id)!;
      Object.assign(row, data);
      return { ...row };
    }),
    updateMany: vi.fn(async () => {
      for (const row of rows) row.isDefault = false;
      return { count: rows.length };
    }),
    delete: vi.fn(async ({ where }: { where: { id: string } }) => {
      rows = rows.filter((r) => r.id !== where.id);
    }),
  };
  const db = {
    savedAddress: table,
    place: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        where.id === PLACE ? { id: PLACE, code: '34-kadikoy' } : null,
      ),
    },
    $transaction: vi.fn(async (work: unknown) =>
      typeof work === 'function' ? work({ savedAddress: table }) : Promise.all(work as []),
    ),
  };
  const databases = { db: () => db } as unknown as DatabaseRouter;
  // Doğrulama siparişle aynı kod: yalnızca veritabanını kullanır.
  const orders = Object.assign(Object.create(OrdersService.prototype) as OrdersService, {
    databases,
  });
  const places = {
    chain: vi.fn(async (_m: unknown, _l: unknown, id: string) => {
      if (id !== PLACE) throw new Error('yok');
      return [
        { id: REGION, name: 'İstanbul' },
        { id: PLACE, name: 'Kadıköy' },
      ];
    }),
  } as unknown as PlacesService;
  const service = new AddressesService(databases, pii, orders, places);
  return { service, table, rows: () => rows };
}

const home = (line = 'Bahariye Cad. No: 5') =>
  savedAddressSchema.parse({
    label: ' Ev ',
    address: {
      kind: 'ADDRESS',
      fullName: 'Ali Veli',
      phone: '0532 765 43 21',
      placeId: PLACE,
      line,
      postalCode: '34710',
    },
  });

describe('AddressesService', () => {
  it('şifreli saklar, ilk adres varsayılan olur, yer adlarıyla döner', async () => {
    const { service, rows } = setup();
    const created = await service.create(user, 'tr', home());
    expect(created).toEqual({
      id: expect.any(String),
      label: 'Ev',
      isDefault: true,
      address: {
        kind: 'ADDRESS',
        fullName: 'Ali Veli',
        phone: '+905327654321',
        placeId: PLACE,
        line: 'Bahariye Cad. No: 5',
        postalCode: '34710',
      },
      regionId: REGION,
      placeNames: ['Kadıköy', 'İstanbul'],
    });
    expect(rows()[0]!.dataEnc).not.toContain('Bahariye');
    expect(JSON.parse(pii.decrypt('TR', rows()[0]!.dataEnc))).toMatchObject({
      placeCode: '34-kadikoy',
    });
  });

  it('aynı adres ikinci kez açılmaz; sınır dolunca reddeder', async () => {
    const { service, rows } = setup();
    const first = await service.create(user, 'tr', home());
    expect((await service.create(user, 'tr', { ...home(), label: 'Başka' })).id).toBe(first.id);
    for (let i = 1; i < MAX_SAVED_ADDRESSES; i++) {
      await service.create(user, 'tr', home(`Sokak No: ${i}`));
    }
    expect(rows()).toHaveLength(MAX_SAVED_ADDRESSES);
    expect((await service.list(user, 'tr')).items[0]!.id).toBe(first.id);
    const error = await rejection(service.create(user, 'tr', home('Taşan sokak 1')));
    expect(error.key).toBe('profile.errors.addressLimit');
    // Sınır doluyken de kayıtlı adres yeniden kullanılabilir.
    expect((await service.create(user, 'tr', home())).id).toBe(first.id);
  });

  it('düzenler, varsayılanı değiştirir; varsayılan silinince en yenisi geçer', async () => {
    const { service, rows } = setup();
    const a = await service.create(user, 'tr', home());
    const b = await service.create(user, 'tr', { ...home('İkinci sokak 2'), isDefault: true });
    const c = await service.create(user, 'tr', home('Üçüncü sokak 3'));
    const defaults = () => rows().filter((r) => r.isDefault);
    expect(defaults().map((r) => r.id)).toEqual([b.id]);

    const edited = await service.update(user, 'tr', a.id, {
      ...home('Yeni sokak 9'),
      label: null,
      isDefault: true,
    });
    expect(edited).toMatchObject({ label: null, isDefault: true });
    expect(edited.address.line).toBe('Yeni sokak 9');
    expect(defaults().map((r) => r.id)).toEqual([a.id]);
    // İşaretsiz düzenleme varsayılanı bozmaz.
    expect((await service.update(user, 'tr', a.id, home('Son sokak 4'))).isDefault).toBe(true);

    await service.remove(user, a.id);
    expect(defaults().map((r) => r.id)).toEqual([c.id]);
    await service.remove(user, b.id);
    expect(defaults().map((r) => r.id)).toEqual([c.id]);
    await service.remove(user, c.id);
    expect(await service.list(user, 'tr')).toEqual({ items: [], max: MAX_SAVED_ADDRESSES });
  });

  it('başkasının ya da olmayan adres bulunamaz; geçersiz adres alan hatası verir', async () => {
    const { service, rows } = setup();
    const mine = await service.create(user, 'tr', home());
    rows()[0]!.userId = randomUUID();
    for (const id of [mine.id, 'x', randomUUID()]) {
      expect((await rejection(service.remove(user, id))).key).toBe(
        'profile.errors.addressNotFound',
      );
    }
    const bad = home();
    const error = await rejection(
      service.create(user, 'tr', {
        ...bad,
        address: { ...bad.address, phone: '123456' } as typeof bad.address,
      }),
    );
    expect(error.details.fields).toEqual([{ field: 'address.phone', code: 'invalid_value' }]);
  });

  it('yeri kalkmış adres yer adı olmadan görünür', async () => {
    const { service, rows } = setup();
    await service.create(user, 'tr', home());
    const row = rows()[0]!;
    const data = JSON.parse(pii.decrypt('TR', row.dataEnc)) as Record<string, unknown>;
    row.dataEnc = pii.encrypt('TR', JSON.stringify({ ...data, placeId: randomUUID() }));
    expect((await service.list(user, 'tr')).items[0]).toMatchObject({
      regionId: null,
      placeNames: [],
    });
  });
});

describe('AddressesController', () => {
  it('oturum sahibinin adreslerine yönlendirir', async () => {
    const service = {
      list: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      makeDefault: vi.fn(),
      remove: vi.fn(),
    };
    const controller = new AddressesController(service as unknown as AddressesService);
    const ctx = { market: 'TR', locale: 'tr' } as never;
    const body = home();
    await controller.list(user, ctx);
    await controller.create(user, ctx, body);
    await controller.update(user, ctx, 'a', body);
    await controller.makeDefault(user, 'a');
    await controller.remove(user, 'a');
    expect(service.list).toHaveBeenCalledWith(user, 'tr');
    expect(service.create).toHaveBeenCalledWith(user, 'tr', body);
    expect(service.update).toHaveBeenCalledWith(user, 'tr', 'a', body);
    expect(service.makeDefault).toHaveBeenCalledWith(user, 'a');
    expect(service.remove).toHaveBeenCalledWith(user, 'a');
    expect(user.userId).toBe(USER_ID);
  });

  it('boş ad saklanmaz', () => {
    expect(savedAddressSchema.parse({ ...home(), label: '  ' }).label).toBeNull();
  });
});
