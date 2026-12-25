import { formatDateTime, formatMoney } from '@argus/i18n';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusBadge } from '../../components/orders/status-badge';
import { Body, Button, Card, Heading, Loading, Notice, Screen, Title } from '../../components/ui';
import { deviceTimeZone } from '../../lib/messaging';
import { usePreferences } from '../../lib/preferences';
import { useCheckoutGroup } from '../../lib/use-checkout-group';
import { MIN_TOUCH, SPACE, TYPE, usePalette } from '../../theme';

const BACK_TO_CART: readonly string[] = ['CANCELLED', 'EXPIRED', 'PARTIAL', 'REFUNDED'];

/** Birlikte ödenen siparişler: sonuç, yeniden ödeme, vazgeçme ve her siparişin kendi ekranı. */
export default function CartOrderScreen() {
  const { t } = useTranslation();
  const palette = usePalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { locale } = usePreferences();
  const timeZone = useMemo(deviceTimeZone, []);
  const { group, error, busy, reload, pay, cancel } = useCheckoutGroup(String(id), { watch: true });

  if (!group) {
    if (!error) return <Loading />;
    return (
      <Screen testID="checkout-group">
        <Notice tone="error" testID="group-error">
          {error.notFound ? t('orders.app.notFound') : error.message}
        </Notice>
        {error.notFound ? null : (
          <Button label={t('states.retry')} variant="secondary" onPress={() => void reload()} />
        )}
      </Screen>
    );
  }

  const { status } = group;
  const open = status === 'PENDING';
  const total = formatMoney(group.total, locale);
  const confirmCancel = () =>
    Alert.alert(t('cart.pending.cancel'), t('cart.confirmCancel'), [
      { text: t('orders.confirm.no'), style: 'cancel' },
      {
        text: t('orders.confirm.yes'),
        style: 'destructive',
        onPress: () => void cancel().then((done) => (done ? router.replace('/cart') : undefined)),
      },
    ]);

  return (
    <Screen testID="checkout-group">
      <Card>
        <Title>{t(`cart.group.title.${status}`)}</Title>
        <Text style={[TYPE.title, { color: palette.accent }]} testID="group-total">
          {total}
        </Text>
        <Body muted>
          {t(`cart.group.hint.${status}`, {
            date: formatDateTime(new Date(group.deadline), locale, timeZone),
          })}
        </Body>
      </Card>
      {group.refund && status !== 'REFUNDED' ? (
        <Notice tone="warning" testID="group-refund">
          {t('cart.group.refund', { amount: formatMoney(group.refund, locale) })}
        </Notice>
      ) : null}
      {group.removed > 0 && (open || status === 'PAID') ? (
        <Notice tone="warning" testID="group-removed">
          {t(`cart.group.removed.${status}`, { count: group.removed })}
        </Notice>
      ) : null}
      {group.declined ? (
        <Notice tone="error" testID="group-declined">
          {t('cart.group.declined')}
        </Notice>
      ) : null}
      {error ? (
        <Notice tone="error" testID="group-error">
          {error.message}
        </Notice>
      ) : null}
      {open ? (
        <>
          <Button
            label={t('orders.checkout.pay', { amount: total })}
            onPress={() => void pay()}
            busy={busy === 'pay'}
            disabled={busy !== null}
            testID="group-pay"
          />
          <Button
            label={t('cart.pending.cancel')}
            variant="secondary"
            onPress={confirmCancel}
            busy={busy === 'cancel'}
            disabled={busy !== null}
            testID="group-cancel"
          />
        </>
      ) : null}
      <Card>
        <Heading>{t('cart.group.orders')}</Heading>
        {group.orders.map((order) => (
          <Pressable
            key={order.id}
            accessibilityRole="link"
            accessibilityLabel={order.listing.title}
            onPress={() => router.push({ pathname: '/order/[id]', params: { id: order.id } })}
            style={styles.order}
          >
            <View style={styles.flex}>
              <Text style={[TYPE.label, { color: palette.foreground }]} numberOfLines={2}>
                {order.listing.title}
              </Text>
              <Text style={[TYPE.small, { color: palette.mutedForeground }]}>
                {formatMoney(order.amounts.buyerTotal, locale)}
              </Text>
            </View>
            <StatusBadge status={order.status} />
          </Pressable>
        ))}
      </Card>
      {BACK_TO_CART.includes(status) || group.removed > 0 ? (
        <Button
          label={t('cart.group.backToCart')}
          variant="secondary"
          onPress={() => router.replace('/cart')}
          testID="group-back"
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  order: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md, minHeight: MIN_TOUCH },
});
