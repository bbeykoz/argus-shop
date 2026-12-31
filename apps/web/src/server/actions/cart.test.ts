import { SessionUnavailableError } from '@argus/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api';
import { loadCartCount } from '../cart';
import { readGuestCart, writeGuestCart } from '../guest-cart';
import { signedInUser } from '../session';
import {
  addToCartAction,
  forgetDroppedAction,
  removeFromCartAction,
  setCartQuantityAction,
} from './cart';

vi.mock('../api', () => ({ api: vi.fn() }));
vi.mock('../session', () => ({ signedInUser: vi.fn(), currentUser: vi.fn(async () => null) }));
vi.mock('../guest-cart', () => ({ readGuestCart: vi.fn(), writeGuestCart: vi.fn() }));
vi.mock('../context', () => ({ pageContext: async () => ({ market: 'TR', locale: 'tr' }) }));
vi.mock('../form', () => ({
  success: (message: unknown, data: unknown) => ({ status: 'success', message, data }),
  failure: (error: { message: string }) => ({ status: 'error', message: error.message }),
  refreshPages: vi.fn(),
}));
vi.mock('../address-form', () => ({ readAddress: vi.fn() }));
vi.mock('../../i18n/navigation', () => ({ getPathname: vi.fn() }));
vi.mock('next/navigation', () => ({ redirect: vi.fn() }));
vi.mock('next-intl/server', () => ({
  getLocale: async () => 'tr',
  getTranslations: async () => (key: string) => key,
}));

const A = '0193a5b2-7c1e-7f00-8a00-000000000001';
const B = '0193a5b2-7c1e-7f00-8a00-000000000002';

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(readGuestCart).mockResolvedValue([]);
});

describe('sepet eylemleri', () => {
  it('oturum bilgisi geçici olarak alınamazsa ziyaretçi çerezine yazılmaz, hata döner', async () => {
    vi.mocked(signedInUser).mockRejectedValue(new SessionUnavailableError(503));
    for (const result of [
      await addToCartAction(A),
      await removeFromCartAction(A),
      await setCartQuantityAction(A, 2),
    ]) {
      expect(result).toMatchObject({ status: 'error', message: 'errors.unavailable' });
    }
    expect(writeGuestCart).not.toHaveBeenCalled();
    expect(api).not.toHaveBeenCalled();
  });

  it('oturum bilgisi alınamazsa sayaç ziyaretçi çerezini üyenin sepeti sanmaz', async () => {
    vi.mocked(signedInUser).mockRejectedValue(new SessionUnavailableError(503));
    vi.mocked(readGuestCart).mockResolvedValue([{ listingId: A, quantity: 1 }]);
    expect(await loadCartCount()).toEqual({ count: 0, listingIds: [], refs: [] });
  });

  it('aynı ürünün iki bedeni çerezde iki satırdır; kimliği bozuk satır yazılmaz', async () => {
    vi.mocked(signedInUser).mockResolvedValue(null);
    vi.mocked(readGuestCart).mockResolvedValue([{ listingId: A, variantId: B, quantity: 2 }]);
    expect(await loadCartCount()).toEqual({
      count: 1,
      listingIds: [A],
      refs: [`${A}_${B}`],
    });
    expect(await removeFromCartAction(`${A}_x`)).toMatchObject({ status: 'error' });
    expect(await removeFromCartAction(`${A}_${B}`)).toMatchObject({ status: 'success', data: 0 });
    expect(writeGuestCart).toHaveBeenCalledWith([]);
  });

  it('satıştan kalkan ürünler çerezden silinir; kalanlar durur', async () => {
    vi.mocked(signedInUser).mockResolvedValue(null);
    vi.mocked(readGuestCart).mockResolvedValue([
      { listingId: A, quantity: 1 },
      { listingId: B, quantity: 3 },
    ]);
    expect(await forgetDroppedAction([A, 'bozuk'])).toMatchObject({ status: 'success', data: 1 });
    expect(writeGuestCart).toHaveBeenCalledWith([{ listingId: B, quantity: 3 }]);
  });
});
