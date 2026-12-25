import { render } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../i18n';
import type { TokenStore } from '../lib/api/client';
import { CartProvider } from '../lib/cart';
import { FavoritesProvider } from '../lib/favorites';
import { PreferencesTestProvider, type Preferences } from '../lib/preferences';
import { PushProvider } from '../lib/push';
import { RealtimeProvider } from '../lib/realtime';
import { SessionProvider } from '../lib/session';

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

export function testPreferences(overrides: Partial<Preferences> = {}): Preferences {
  return {
    market: 'TR',
    suggestedMarket: 'TR',
    locale: 'tr',
    biometric: false,
    deviceId: 'device-0123456789abcdef',
    chooseMarket: jest.fn(async () => undefined),
    chooseLocale: jest.fn(async () => undefined),
    setBiometric: jest.fn(async () => undefined),
    ...overrides,
  };
}

export interface RenderAppOptions {
  readonly prefs?: Preferences;
  readonly tokens: TokenStore;
  readonly fetch: typeof fetch;
  /** Gerçek zamanlı sağlayıcı (sahte Socket.IO, ADR-0073); yoksa kanal kapalı sayılır. */
  readonly realtime?: boolean;
  /** Push sağlayıcısı (sahte expo-notifications, ADR-0074). */
  readonly push?: boolean;
  /** Sepet sağlayıcısı (ADR-0103); yoksa sepet boş. */
  readonly cart?: boolean;
}

/** Ekranı gerçek oturum sağlayıcısıyla, sahte API ve bellek içi token deposuyla çizer. */
export async function renderApp(ui: ReactElement, options: RenderAppOptions) {
  const prefs = options.prefs ?? testPreferences();
  await i18n.changeLanguage(prefs.locale);
  const inner = (
    <FavoritesProvider>{options.cart ? <CartProvider>{ui}</CartProvider> : ui}</FavoritesProvider>
  );
  const withPush = options.push ? <PushProvider>{inner}</PushProvider> : inner;
  return render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <PreferencesTestProvider value={prefs}>
        <SessionProvider tokens={options.tokens} fetchImpl={options.fetch}>
          {options.realtime ? <RealtimeProvider>{withPush}</RealtimeProvider> : withPush}
        </SessionProvider>
      </PreferencesTestProvider>
    </SafeAreaProvider>,
  );
}

export const ME = {
  id: 'u1',
  market: 'TR',
  locale: 'tr',
  email: 'ayse@example.com',
  emailVerified: true,
  phone: null,
  phoneVerified: false,
  twoFactorEnabled: false,
  kycLevel: 0,
  status: 'ACTIVE',
  pendingConsents: [],
  displayName: 'Ayşe',
} as const;
