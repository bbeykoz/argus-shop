import '../i18n';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useTranslation } from 'react-i18next';
import { useColorScheme } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppLock } from '../components/app-lock';
import { Loading } from '../components/ui';
import { FavoritesProvider } from '../lib/favorites';
import { PreferencesProvider, usePreferences } from '../lib/preferences';
import { RealtimeProvider } from '../lib/realtime';
import { SessionProvider, useSession } from '../lib/session';
import { usePalette } from '../theme';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <PreferencesProvider>
        <SessionProvider>
          <RealtimeProvider>
            <FavoritesProvider>
              <RootStack />
            </FavoritesProvider>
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
  const scheme = useColorScheme();

  if (session.status === 'loading') return <Loading />;
  const hasMarket = prefs.market !== null;
  const signedIn = session.status === 'signedIn';

  return (
    <AppLock>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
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
          <Stack.Screen name="listing/[id]" options={{ title: '' }} />
          <Stack.Protected guard={!signedIn}>
            <Stack.Screen name="login" options={{ title: t('auth.login.title') }} />
            <Stack.Screen name="mfa" options={{ title: t('auth.mfa.title') }} />
            <Stack.Screen name="register" options={{ title: t('auth.register.title') }} />
            <Stack.Screen name="verify-email" options={{ title: t('auth.verifyEmail.title') }} />
            <Stack.Screen name="forgot-password" options={{ title: t('auth.forgot.title') }} />
          </Stack.Protected>
          <Stack.Protected guard={signedIn}>
            <Stack.Screen name="phone" options={{ title: t('phone.title') }} />
            <Stack.Screen name="favorites" options={{ title: t('favorites.title') }} />
            <Stack.Screen name="conversation/[id]" options={{ title: '' }} />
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
