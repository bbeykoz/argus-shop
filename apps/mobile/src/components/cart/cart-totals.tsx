import { formatMoney } from '@argus/i18n';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import type { CartView } from '../../lib/api/cart-types';
import { usePreferences } from '../../lib/preferences';
import { SPACE } from '../../theme';
import { Line } from '../orders/line';
import { Body, Card, Heading } from '../ui';

/** Sepetin tutar özeti; sepet ve ödeme ekranında aynı. */
export function CartTotals({ cart }: { readonly cart: CartView }) {
  const { t } = useTranslation();
  const { locale } = usePreferences();
  const { items, multiBuy, shipping, serviceFee, total } = cart.totals;
  return (
    <Card>
      <View style={styles.gap}>
        <Heading>{t('cart.summary')}</Heading>
        <Line label={t('cart.items')} value={formatMoney(items, locale)} />
        {multiBuy.amountMinor > 0 ? (
          <Line
            label={t('orders.amounts.multiBuy')}
            value={formatMoney({ ...multiBuy, amountMinor: -multiBuy.amountMinor }, locale)}
          />
        ) : null}
        {cart.needsAddress ? (
          <Line
            label={t('orders.amounts.shipping')}
            value={
              shipping.amountMinor > 0 ? formatMoney(shipping, locale) : t('cart.freeShipping')
            }
          />
        ) : null}
        {serviceFee.amountMinor > 0 ? (
          <Line label={t('orders.amounts.serviceFee')} value={formatMoney(serviceFee, locale)} />
        ) : null}
        <Line
          label={t('orders.amounts.total')}
          value={formatMoney(total, locale)}
          strong
          testID="cart-total"
        />
        <Body muted>{t('cart.escrow')}</Body>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({ gap: { gap: SPACE.sm } });
