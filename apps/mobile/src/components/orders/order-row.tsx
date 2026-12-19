import { formatDate, formatMoney } from '@argus/i18n';
import type { Locale } from '@argus/types';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { OrderSummary } from '../../lib/api/order-types';
import { CLOSED_STATUSES, needsAttention } from '../../lib/orders';
import { MIN_TOUCH, SPACE, TYPE, usePalette } from '../../theme';
import { AttentionBadge, StatusBadge } from './status-badge';

/** Siparişler listesinin satırı: ilan, tarih, teslim şekli, tutar (alıcıya toplam, satıcıya net). */
export function OrderRow({
  order,
  locale,
  timeZone,
  onPress,
}: {
  readonly order: OrderSummary;
  readonly locale: Locale;
  readonly timeZone: string;
  readonly onPress: () => void;
}) {
  const { t } = useTranslation();
  const palette = usePalette();
  const amount = order.role === 'buyer' ? order.amounts.buyerTotal : order.amounts.sellerNet;
  const closed = CLOSED_STATUSES.includes(order.status);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${order.listing.title}, ${t(`orders.status.${order.status}`)}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: pressed ? palette.muted : palette.card,
          borderColor: palette.border,
          opacity: closed ? 0.7 : 1,
        },
      ]}
      testID={`order-${order.id}`}
    >
      <View style={styles.line}>
        <Text style={[TYPE.label, styles.flex, { color: palette.foreground }]} numberOfLines={1}>
          {order.listing.title}
        </Text>
        <Text style={[TYPE.label, { color: palette.foreground }]}>
          {formatMoney(amount, locale)}
        </Text>
      </View>
      <Text style={[TYPE.small, { color: palette.mutedForeground }]}>
        {formatDate(new Date(order.createdAt), locale, timeZone)} ·{' '}
        {t(`orders.fulfillment.${order.fulfillment}`)}
      </Text>
      <View style={styles.badges}>
        <StatusBadge status={order.status} />
        {needsAttention(order.actions) ? <AttentionBadge /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: {
    minHeight: MIN_TOUCH,
    gap: SPACE.xs,
    paddingHorizontal: SPACE.lg,
    paddingVertical: SPACE.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  line: { flexDirection: 'row', gap: SPACE.sm, alignItems: 'center' },
  badges: { flexDirection: 'row', gap: SPACE.sm, flexWrap: 'wrap' },
});
