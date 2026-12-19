import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { StandingBanner } from '../../components/standing-banner';
import { Body, Button, Notice, Screen, Title } from '../../components/ui';
import { useSession } from '../../lib/session';
import { isBlocked } from '../../lib/standing';
import { SPACE, usePalette } from '../../theme';

/**
 * Ekle sekmesi: hızlı ilanın girişi. İlan vermek oturum ve doğrulanmış telefon (KYC 1) ister;
 * eksikse önce o adım gösterilir. Kamera izni "Fotoğraf çek"e dokununca istenir.
 */
export default function PostTab() {
  const { t } = useTranslation();
  const palette = usePalette();
  const { status, me } = useSession();

  if (status !== 'signedIn') {
    return (
      <Screen testID="tab-screen-post">
        <Title>{t('sell.entry.title')}</Title>
        <Notice tone="info">{t('sell.entry.signIn')}</Notice>
        <Button
          label={t('account.login')}
          onPress={() => router.push('/login')}
          testID="post-login"
        />
        <Button
          label={t('account.register')}
          variant="secondary"
          onPress={() => router.push('/register')}
        />
      </Screen>
    );
  }

  // Yaptırım altındaki hesap yeni ilan yayınlayamaz (ADR-0051, ADR-0075).
  if (isBlocked(me?.status, 'publish')) {
    return (
      <Screen testID="tab-screen-post">
        <Title>{t('sell.entry.title')}</Title>
        <StandingBanner />
      </Screen>
    );
  }

  if (!me?.phoneVerified) {
    return (
      <Screen testID="tab-screen-post">
        <Title>{t('sell.entry.title')}</Title>
        <Notice tone="warning" testID="post-phone-required">
          {t('sell.entry.phone')}
        </Notice>
        <Button
          label={t('sell.entry.verifyPhone')}
          onPress={() => router.push('/phone')}
          testID="post-verify-phone"
        />
      </Screen>
    );
  }

  return (
    <Screen testID="tab-screen-post">
      <View style={styles.hero}>
        <Ionicons name="camera-outline" size={64} color={palette.primary} />
        <Title>{t('sell.entry.title')}</Title>
        <Body muted>{t('sell.entry.body')}</Body>
      </View>
      <Button
        label={t('sell.entry.camera')}
        onPress={() => router.push({ pathname: '/sell', params: { source: 'camera' } })}
        testID="post-camera"
      />
      <Button
        label={t('sell.entry.library')}
        variant="secondary"
        onPress={() => router.push({ pathname: '/sell', params: { source: 'library' } })}
        testID="post-library"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: SPACE.md, paddingVertical: SPACE.xl },
});
