import Ionicons from '@expo/vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { SPACE, usePalette } from '../theme';
import { Sheet } from './search-sheets';
import { Body, Button } from './ui';

/**
 * Sistem izninden önce kısa açıklama (ADR-0074): kullanıcı neden bildirim alacağını görür, "Şimdi
 * değil" derse sistem penceresi hiç açılmaz ve izin sonra ayarlardan istenebilir.
 */
export function PushPrompt({
  visible,
  onAllow,
  onLater,
}: {
  readonly visible: boolean;
  readonly onAllow: () => void;
  readonly onLater: () => void;
}) {
  const { t } = useTranslation();
  const palette = usePalette();
  return (
    <Sheet visible={visible} title={t('push.promptTitle')} onClose={onLater} testID="push-prompt">
      <View style={styles.icon}>
        <Ionicons name="notifications-outline" size={48} color={palette.primary} />
      </View>
      <Body>{t('push.promptBody')}</Body>
      <Button label={t('push.promptAllow')} onPress={onAllow} testID="push-prompt-allow" />
      <Button
        label={t('push.promptLater')}
        variant="link"
        onPress={onLater}
        testID="push-prompt-later"
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  icon: { alignItems: 'center', paddingVertical: SPACE.md },
});
