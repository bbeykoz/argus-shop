import {
  isLocale,
  isMarket,
  parseGuestCart,
  serializeGuestCart,
  type GuestLine,
  type Locale,
  type Market,
} from '@argus/types';
import { randomUUID } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import type { StoredSession, TokenStore } from './api/client';

/**
 * Cihazdaki kalıcı değerler. Tokenlar yalnızca bu cihazda ve kilit açıkken okunabilir
 * (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`: yedeğe ve başka cihaza taşınmaz).
 */
const KEYS = {
  session: 'argus.session',
  device: 'argus.device',
  market: 'argus.market',
  locale: 'argus.locale',
  biometric: 'argus.biometric',
  pushDevice: 'argus.pushDevice',
  pushAsked: 'argus.pushAsked',
} as const;

const SECRET: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

function parseSession(raw: string | null): StoredSession | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<StoredSession>;
    return typeof value.accessToken === 'string' &&
      typeof value.refreshToken === 'string' &&
      typeof value.refreshTokenExpiresAt === 'string'
      ? (value as StoredSession)
      : null;
  } catch {
    return null;
  }
}

/** SecureStore okuması her istekte yapılmasın diye bellekte de tutulur. */
export function createSecureTokenStore(): TokenStore {
  let cached: StoredSession | null | undefined;
  return {
    async get() {
      if (cached === undefined) {
        cached = parseSession(await SecureStore.getItemAsync(KEYS.session, SECRET));
        if (cached && Date.parse(cached.refreshTokenExpiresAt) <= Date.now()) {
          cached = null;
          await SecureStore.deleteItemAsync(KEYS.session, SECRET);
        }
      }
      return cached;
    },
    async set(session) {
      cached = session;
      await SecureStore.setItemAsync(KEYS.session, JSON.stringify(session), SECRET);
    },
    async clear() {
      cached = null;
      await SecureStore.deleteItemAsync(KEYS.session, SECRET);
    },
  };
}

/** Kuruluma özgü rastgele cihaz kimliği (`X-Argus-Device`; risk ve oturum listesi için). */
export async function loadDeviceId(): Promise<string> {
  const existing = await SecureStore.getItemAsync(KEYS.device);
  if (existing && /^[A-Za-z0-9_-]{16,64}$/.test(existing)) return existing;
  const created = randomUUID().replace(/-/g, '');
  await SecureStore.setItemAsync(KEYS.device, created);
  return created;
}

export interface StoredPreferences {
  readonly market: Market | null;
  readonly locale: Locale | null;
  readonly biometric: boolean;
}

export async function loadPreferences(): Promise<StoredPreferences> {
  const [market, locale, biometric] = await Promise.all([
    SecureStore.getItemAsync(KEYS.market),
    SecureStore.getItemAsync(KEYS.locale),
    SecureStore.getItemAsync(KEYS.biometric),
  ]);
  return {
    market: market && isMarket(market) ? market : null,
    locale: locale && isLocale(locale) ? locale : null,
    biometric: biometric === 'on',
  };
}

export const savePreference = {
  market: (market: Market) => SecureStore.setItemAsync(KEYS.market, market),
  locale: (locale: Locale) => SecureStore.setItemAsync(KEYS.locale, locale),
  biometric: (on: boolean) =>
    on
      ? SecureStore.setItemAsync(KEYS.biometric, 'on')
      : SecureStore.deleteItemAsync(KEYS.biometric),
};

/**
 * Push kaydı (ADR-0074): API'nin verdiği cihaz kimliği (çıkışta silmek için) ve izin açıklamasının
 * bir kez gösterildiği bilgisi.
 */
export const pushStore = {
  deviceId: async () => {
    const value = await SecureStore.getItemAsync(KEYS.pushDevice);
    return value && /^[A-Za-z0-9_-]{1,128}$/.test(value) ? value : null;
  },
  saveDeviceId: (id: string) => SecureStore.setItemAsync(KEYS.pushDevice, id),
  clearDeviceId: () => SecureStore.deleteItemAsync(KEYS.pushDevice),
  asked: async () => (await SecureStore.getItemAsync(KEYS.pushAsked)) === 'yes',
  markAsked: () => SecureStore.setItemAsync(KEYS.pushAsked, 'yes'),
};

/** Ziyaretçinin sepeti, market başına (ADR-0103): yalnızca ilan kimliği ve adet. */
const cartKey = (market: Market) => `argus.cart.${market}`;

export const guestCartStore = {
  read: async (market: Market, max: number): Promise<GuestLine[]> =>
    parseGuestCart(await SecureStore.getItemAsync(cartKey(market)), max),
  write: (market: Market, lines: readonly GuestLine[]) =>
    lines.length > 0
      ? SecureStore.setItemAsync(cartKey(market), serializeGuestCart(lines))
      : SecureStore.deleteItemAsync(cartKey(market)),
};
