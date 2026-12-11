import { describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../auth/auth.types.js';
import {
  AdminStoresController,
  cancelSchema,
  extendSchema,
  MyStoreController,
  PublicStoresController,
  storePurchaseSchema,
  storeSchema,
} from './stores.controller.js';

const user = { userId: 'u', market: 'TR' } as AuthUser;
const meta = { ip: '203.0.113.5', userAgent: 'vitest' };
const ok = () => vi.fn(async (..._args: unknown[]) => ({}));

function services() {
  return {
    stores: {
      mine: ok(),
      save: ok(),
      createImageUpload: ok(),
      setImage: ok(),
      publicStore: ok(),
    },
    subscriptions: {
      purchase: ok(),
      setAutoRenew: ok(),
      list: ok(),
      purchases: ok(),
      extend: ok(),
      cancel: ok(),
    },
  };
}

describe('mağaza uçları', () => {
  it('Mağazam: okuma, vitrin, görseller, abonelik ve otomatik yenileme', async () => {
    const s = services();
    const c = new MyStoreController(s.stores as never, s.subscriptions as never);
    await c.mine(user);
    expect(s.stores.mine).toHaveBeenCalledWith(user);
    const body = { slug: 'oto', name: 'Oto', about: null, city: null };
    await c.save(user, meta, body);
    expect(s.stores.save).toHaveBeenCalledWith(user, body, meta);
    await c.uploadUrl(user, 'cover', { contentType: 'image/png', size: 10 });
    await c.uploadUrl(user, 'other', { contentType: 'image/png', size: 10 });
    expect(s.stores.createImageUpload.mock.calls).toEqual([
      [user, 'cover', 'image/png', 10],
      [user, 'logo', 'image/png', 10],
    ]);
    await c.setImage(user, meta, 'logo', { key: 'k' });
    await c.removeImage(user, meta, 'cover');
    expect(s.stores.setImage.mock.calls).toEqual([
      [user, 'logo', 'k', meta],
      [user, 'cover', null, meta],
    ]);
    const purchase = { plan: 'gallery', months: 1, method: 'CARD' as const };
    await c.purchase(user, { market: 'TR', locale: 'en' } as never, meta, 'key-0001', purchase);
    expect(s.subscriptions.purchase).toHaveBeenCalledWith(user, 'key-0001', purchase, {
      locale: 'en',
      ip: meta.ip,
    });
    await c.setAutoRenew(user, 'gallery', { autoRenew: true });
    expect(s.subscriptions.setAutoRenew).toHaveBeenCalledWith(user, 'gallery', true);
  });

  it('herkese açık mağaza: market bağlamdan', async () => {
    const s = services();
    await new PublicStoresController(s.stores as never).store({ market: 'BG' } as never, 'avto');
    expect(s.stores.publicStore).toHaveBeenCalledWith('BG', 'avto');
  });

  it('gövdeler: adres küçük harfe, boş metin null; plan, dönem, yöntem; gerekçe', () => {
    expect(storeSchema.parse({ slug: ' Oto-Yildiz ', name: 'Oto', about: '  ' })).toEqual({
      slug: 'oto-yildiz',
      name: 'Oto',
      about: null,
      city: null,
    });
    expect(storeSchema.safeParse({ slug: 'oto', name: 'O' }).success).toBe(false);
    expect(
      storePurchaseSchema.safeParse({ plan: 'gallery', months: 0, method: 'CARD' }).success,
    ).toBe(false);
    expect(
      storePurchaseSchema.safeParse({ plan: 'gallery', months: 1, method: 'CASH' }).success,
    ).toBe(false);
    expect(extendSchema.safeParse({ days: 0, note: 'Telafi süresi' }).success).toBe(false);
    expect(extendSchema.safeParse({ days: 7, note: 'kısa' }).success).toBe(false);
    expect(cancelSchema.safeParse({ note: 'Sahte belge tespit edildi' }).success).toBe(true);
  });

  it('personel: liste, satışlar, uzatma ve iptal', async () => {
    const s = services();
    const c = new AdminStoresController(s.subscriptions as never);
    await c.list('tr', 'ended', '1');
    await c.list('bg', 'x', 'y');
    expect(s.subscriptions.list.mock.calls).toEqual([
      ['TR', { state: 'ended', page: 1 }],
      ['BG', { state: 'active', page: 0 }],
    ]);
    await c.purchases('tr', '2027-01', 'FAILED', '0');
    await c.purchases('tr', 'bad', 'NOPE', undefined);
    expect(s.subscriptions.purchases.mock.calls).toEqual([
      ['TR', { period: '2027-01', status: 'FAILED', page: 0 }],
      ['TR', { period: undefined, status: undefined, page: 0 }],
    ]);
    await c.extend('tr', 'tr_1', { days: 7, note: 'Kesinti telafisi' }, user, meta);
    expect(s.subscriptions.extend).toHaveBeenCalledWith(
      'TR',
      'tr_1',
      7,
      'Kesinti telafisi',
      user,
      meta,
    );
    await c.cancel('tr', 'tr_1', { note: 'Sahte belge tespiti' }, user, meta);
    expect(s.subscriptions.cancel).toHaveBeenCalledWith(
      'TR',
      'tr_1',
      'Sahte belge tespiti',
      user,
      meta,
    );
  });
});
