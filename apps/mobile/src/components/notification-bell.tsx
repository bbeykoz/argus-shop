import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRealtime } from '../lib/realtime';
import { useSession } from '../lib/session';
import { MIN_TOUCH, TYPE, usePalette } from '../theme';

/** Ana sayfa başlığındaki zil: okunmamış bildirim rozeti, dokununca bildirimler (ADR-0074). */
export function NotificationBell() {
  const { t } = useTranslation();
  const palette = usePalette();
  const { status } = useSession();
  const { notifications } = useRealtime();
  if (status !== 'signedIn') return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('notifications:page.bell', { count: notifications })}
      onPress={() => router.push('/notifications')}
      hitSlop={8}
      style={styles.bell}
      testID="header-bell"
    >
      <Ionicons name="notifications-outline" size={24} color={palette.foreground} />
      {notifications > 0 ? (
        <View
          style={[styles.badge, { backgroundColor: palette.danger }]}
          testID="header-bell-badge"
        >
          <Text style={[TYPE.small, styles.count, { color: palette.primaryForeground }]}>
            {notifications > 99 ? '99+' : notifications}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bell: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: 4,
    right: 2,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  count: { fontSize: 11, lineHeight: 14, fontWeight: '700' },
});
