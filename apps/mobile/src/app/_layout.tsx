import '../i18n';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useTranslation } from 'react-i18next';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppLock } from '../components/app-lock';
import { CartButton } from '../components/cart/cart-button';
import { NotificationTaps } from '../components/notification-taps';
import { Loading } from '../components/ui';
import { CartProvider } from '../lib/cart';
import { FavoritesProvider } from '../lib/favorites';
import { PreferencesProvider, usePreferences } from '../lib/preferences';
import { PushProvider } from '../lib/push';
import { RealtimeProvider } from '../lib/realtime';
import { RecentlyViewedProvider } from '../lib/recently-viewed';
import { SessionProvider, useSession } from '../lib/session';
import { usePalette } from '../theme';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <PreferencesProvider>
        <SessionProvider>
          <RealtimeProvider>
            <PushProvider>
              <FavoritesProvider>
                <RecentlyViewedProvider>
                  <CartProvider>
                    <RootStack />
                  </CartProvider>
                </RecentlyViewedProvider>
              </FavoritesProvider>
            </PushProvider>
          </RealtimeProvider>
        </SessionProvider>
      </PreferencesProvider>
    </SafeAreaProvider>
  );
}

/**
 * Ekran erişimi `Stack.Protected` ile: market seçilmeden yalnızca karşılama ekranı; oturum
 * kapalıyken giriş/kayıt ekranları; oturum açıkken hesap ekranları. Koşul değişince
 * expo-router erişilemeyen ekrandan kendisi çıkar (ör. girişten sonra giriş ekranı kapanır).
 */
function RootStack() {
  const { t } = useTranslation();
  const prefs = usePreferences();
  const session = useSession();
  const palette = usePalette();

  if (session.status === 'loading') return <Loading />;
  const hasMarket = prefs.market !== null;
  const signedIn = session.status === 'signedIn';

  return (
    <AppLock>
      {/* İki palet de uzay grisi tonunda (ADR-0094): durum çubuğu her zaman açık yazılı. */}
      <StatusBar style="light" />
      {hasMarket ? <NotificationTaps /> : null}
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: palette.card },
          headerTintColor: palette.foreground,
          contentStyle: { backgroundColor: palette.background },
          headerBackTitle: t('nav.back'),
        }}
      >
        <Stack.Protected guard={!hasMarket}>
          <Stack.Screen name="welcome" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={hasMarket}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="search" options={{ headerShown: false }} />
          <Stack.Screen name="category/[id]" options={{ title: '' }} />
          <Stack.Screen name="games" options={{ title: t('games.title') }} />
          <Stack.Screen name="game/[value]" options={{ title: '' }} />
          <Stack.Screen
            name="listing/[id]"
            options={{ title: '', headerRight: () => <CartButton /> }}
          />
          <Stack.Screen name="user/[id]" options={{ title: '' }} />
          <Stack.Screen
            name="store/[slug]"
            options={{ title: '', headerRight: () => <CartButton /> }}
          />
          <Stack.Screen name="cart" options={{ title: t('cart.title') }} />
          <Stack.Protected guard={!signedIn}>
            <Stack.Screen name="login" options={{ title: t('auth.login.title') }} />
            <Stack.Screen name="mfa" options={{ title: t('auth.mfa.title') }} />
            <Stack.Screen name="register" options={{ title: t('auth.register.title') }} />
            <Stack.Screen name="verify-email" options={{ title: t('auth.verifyEmail.title') }} />
            <Stack.Screen name="forgot-password" options={{ title: t('auth.forgot.title') }} />
          </Stack.Protected>
          <Stack.Protected guard={signedIn}>
            <Stack.Screen name="phone" options={{ title: t('phone.title') }} />
            <Stack.Screen name="delete-account" options={{ title: t('deleteAccount.title') }} />
            <Stack.Screen name="favorites" options={{ title: t('favorites.title') }} />
            <Stack.Screen name="my-listings" options={{ title: t('myListings.title') }} />
            <Stack.Screen name="open" options={{ headerShown: false, animation: 'none' }} />
            <Stack.Screen name="saved-searches" options={{ title: t('savedSearches.title') }} />
            <Stack.Screen name="conversation/[id]" options={{ title: '' }} />
            <Stack.Screen name="order/[id]" options={{ title: t('orders.detail.title') }} />
            <Stack.Screen name="cart-checkout" options={{ title: t('cart.checkout.title') }} />
            <Stack.Screen name="cart-order/[id]" options={{ title: t('cart.group.orders') }} />
            <Stack.Screen name="checkout" options={{ title: t('orders.checkout.title') }} />
            <Stack.Screen name="notifications" options={{ title: t('notifications:page.title') }} />
            <Stack.Screen
              name="notification-settings"
              options={{ title: t('notifications:settings.title') }}
            />
            <Stack.Screen
              name="sell"
              options={{
                headerShown: false,
                presentation: 'fullScreenModal',
                gestureEnabled: false,
              }}
            />
          </Stack.Protected>
        </Stack.Protected>
      </Stack>
    </AppLock>
  );
}
