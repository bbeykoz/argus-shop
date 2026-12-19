import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import type { OrderStatus } from '../../lib/api/order-types';
import { statusTone } from '../../lib/orders';
import { RADIUS, SPACE, TYPE, usePalette } from '../../theme';

/** Sipariş durumu rozeti (web ile aynı renk mantığı). */
export function StatusBadge({
  status,
  testID,
}: {
  readonly status: OrderStatus;
  readonly testID?: string;
}) {
  const { t } = useTranslation();
  const palette = usePalette();
  const colors = {
    trust: { bg: palette.trustMuted, fg: palette.trust },
    accent: { bg: palette.accentMuted, fg: palette.accentForeground },
    primary: { bg: palette.muted, fg: palette.primary },
    neutral: { bg: palette.muted, fg: palette.mutedForeground },
  }[statusTone(status)];
  return (
    <View style={[styles.badge, { backgroundColor: colors.bg }]} testID={testID}>
      <Text style={[TYPE.small, styles.text, { color: colors.fg }]}>
        {t(`orders.status.${status}`)}
      </Text>
    </View>
  );
}

/** "Sıra sizde" rozeti. */
export function AttentionBadge() {
  const { t } = useTranslation();
  const palette = usePalette();
  return (
    <View style={[styles.badge, { backgroundColor: palette.accent }]}>
      <Text style={[TYPE.small, styles.text, { color: palette.accentForeground }]}>
        {t('orders.list.actionNeeded')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACE.sm,
    paddingVertical: 2,
  },
  text: { fontWeight: '600' },
});
