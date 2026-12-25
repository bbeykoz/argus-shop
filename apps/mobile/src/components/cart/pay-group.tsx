import { formatMoney } from '@argus/i18n';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { usePreferences } from '../../lib/preferences';
import { useCheckoutGroup } from '../../lib/use-checkout-group';
import { SPACE } from '../../theme';
import { Body, Button } from '../ui';

/** Sepetle açılan sipariş tek başına ödenmez: düğme sepetin tamamını ve toplamı gösterir. */
export function PayGroup({ groupId }: { readonly groupId: string }) {
  const { t } = useTranslation();
  const { locale } = usePreferences();
  const { group } = useCheckoutGroup(groupId);
  return (
    <View style={styles.gap}>
      <Body muted>{t('cart.payAllHint')}</Body>
      <Button
        label={
          group
            ? t('cart.payAll', {
                count: group.orders.filter((order) => order.status === 'PENDING_PAYMENT').length,
                total: formatMoney(group.total, locale),
              })
            : t('orders.actions.payTogether')
        }
        onPress={() => router.push({ pathname: '/cart-order/[id]', params: { id: groupId } })}
        testID="order-pay-group"
      />
    </View>
  );
}

const styles = StyleSheet.create({ gap: { gap: SPACE.sm } });
