import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, StyleSheet, View } from 'react-native';
import { authenticate } from '../lib/biometric';
import { usePreferences } from '../lib/preferences';
import { useSession } from '../lib/session';
import { SPACE, usePalette } from '../theme';
import { Body, Button, Title } from './ui';

/**
 * Biyometrik kilit (isteğe bağlı, Hesabım > Ayarlar). Açıksa, saklanan oturumla açılışta ve
 * uygulama arka plandan döndüğünde Face ID / parmak izi istenir. Yalnızca `background`
 * durumunda kilitlenir: iOS'ta Face ID penceresi uygulamayı `inactive` yapar, bu da kilidi
 * yeniden tetiklemesin. Doğrulanamayan kullanıcı şifreyle girişe yönlenir (oturum kapatılır).
 */
export function AppLock({ children }: { readonly children: ReactNode }) {
  const { t } = useTranslation();
  const prefs = usePreferences();
  const session = useSession();
  const enabled = prefs.biometric && session.status === 'signedIn';
  const [locked, setLocked] = useState(() => enabled && session.restored);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  useEffect(() => {
    if (!enabled) setLocked(false);
  }, [enabled]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background' && enabledRef.current) setLocked(true);
    });
    return () => subscription.remove();
  }, []);

  const unlock = useCallback(async () => {
    const ok = await authenticate({
      promptMessage: t('lock.prompt'),
      cancelLabel: t('lock.cancel'),
    });
    if (ok) setLocked(false);
  }, [t]);

  useEffect(() => {
    if (locked) void unlock();
  }, [locked, unlock]);

  const passwordLogin = useCallback(async () => {
    await session.logout();
    setLocked(false);
  }, [session]);

  return (
    <View style={styles.fill}>
      <View
        style={styles.fill}
        accessibilityElementsHidden={locked}
        importantForAccessibility={locked ? 'no-hide-descendants' : 'auto'}
      >
        {children}
      </View>
      {locked ? <LockScreen onUnlock={unlock} onPassword={passwordLogin} /> : null}
    </View>
  );
}

function LockScreen({
  onUnlock,
  onPassword,
}: {
  readonly onUnlock: () => Promise<void>;
  readonly onPassword: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const palette = usePalette();
  return (
    <View
      testID="app-lock"
      accessibilityViewIsModal
      style={[StyleSheet.absoluteFill, styles.lock, { backgroundColor: palette.background }]}
    >
      <Title>{t('lock.title')}</Title>
      <Body muted>{t('lock.body')}</Body>
      <Button label={t('lock.unlock')} onPress={() => void onUnlock()} testID="lock-unlock" />
      <Button
        label={t('lock.password')}
        variant="secondary"
        onPress={() => void onPassword()}
        testID="lock-password"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  lock: { justifyContent: 'center', padding: SPACE.xl, gap: SPACE.lg },
});
