import { getMarketConfig, localizedUrl } from '@argus/config';
import { formatDateTime, formatMoney } from '@argus/i18n';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { HandoverCodeCard, HandoverEntry } from '../../components/orders/handover';
import { ShipSheet } from '../../components/orders/ship-sheet';
import { StatusBadge } from '../../components/orders/status-badge';
import { StandingBanner } from '../../components/standing-banner';
import { Body, Button, Card, Heading, Loading, Notice, Screen } from '../../components/ui';
import type { Money, OrderDetail } from '../../lib/api/order-types';
import { env } from '../../lib/env';
import { deviceTimeZone } from '../../lib/messaging';
import {
  activeDeadline,
  actKinds,
  needsSite,
  orderSteps,
  stepKey,
  type ActKind,
} from '../../lib/orders';
import { usePreferences } from '../../lib/preferences';
import { useSession } from '../../lib/session';
import { useOrder } from '../../lib/use-order';
import { SPACE, TYPE, usePalette } from '../../theme';

/**
 * Sipariş ayrıntısı (ADR-0075): ilerleme, süre, işlemler, tutar, kargo, teslim bilgileri ve
 * geçmiş. Ödeme, onay, iptal, kargolama ve elden teslim uygulamada; uyuşmazlık, dijital teslim
 * ve kapora sitede.
 */
export default function OrderScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const view = useOrder(String(id));
  const { load } = view;

  if (load.status === 'loading') return <Loading />;
  if (load.status === 'error') {
    return (
      <Screen testID="order-screen">
        <Notice tone="error" testID="order-error">
          {load.notFound ? t('orders.app.notFound') : load.message}
        </Notice>
        {load.notFound ? null : (
          <Button label={t('account.retry')} onPress={() => void view.reload()} />
        )}
      </Screen>
    );
  }
  return <OrderBody order={load.order} view={view} />;
}

function OrderBody({
  order,
  view,
}: {
  readonly order: OrderDetail;
  readonly view: ReturnType<typeof useOrder>;
}) {
  const { t } = useTranslation();
  const palette = usePalette();
  const { me } = useSession();
  const { locale } = usePreferences();
  const timeZone = useMemo(deviceTimeZone, []);
  const [shipping, setShipping] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const market = me?.market ?? 'TR';
  const config = getMarketConfig(market);
  const money = (m: Money) => formatMoney(m, locale);
  const dateTime = (iso: string) => formatDateTime(new Date(iso), locale, timeZone);
  const seller = order.role === 'seller';
  const deposit = order.fulfillment === 'DEPOSIT';
  const cod = order.fulfillment === 'CASH_ON_DELIVERY';
  const deadline = activeDeadline(order);
  const a = order.amounts;
  const siteUrl = localizedUrl(env.siteUrls[market], locale, 'order', undefined, { id: order.id });

  const confirm = (kind: ActKind) =>
    Alert.alert(t(`orders.actions.${kind}`), t(`orders.confirm.${kind}`), [
      { text: t('orders.confirm.no'), style: 'cancel' },
      {
        text: t('orders.confirm.yes'),
        style: kind === 'cancel' ? 'destructive' : 'default',
        onPress: () => void view.act(kind),
      },
    ]);

  const refresh = async () => {
    setRefreshing(true);
    await view.reload();
    setRefreshing(false);
  };

  return (
    <ScrollView
      style={{ backgroundColor: palette.background }}
      contentContainerStyle={styles.body}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}
      testID="order-screen"
    >
      <Stack.Screen options={{ title: t('orders.detail.title') }} />
      <StandingBanner />
      <Card>
        <View style={styles.gap}>
          <Text style={[TYPE.small, { color: palette.mutedForeground }]}>
            {t(`orders.list.role.${order.role}`)} · {t(`orders.fulfillment.${order.fulfillment}`)}
          </Text>
          <Heading>{order.listing.title}</Heading>
          <StatusBadge status={order.status} testID="order-status" />
          <Progress order={order} />
          {deadline ? (
            <Body testID="order-deadline">
              {t(`orders.deadline.${deadline.key}.${order.role}`, { date: dateTime(deadline.at) })}
            </Body>
          ) : null}
          {order.status === 'DISPUTED' ? (
            <Notice tone="warning">{t('orders.detail.disputed')}</Notice>
          ) : null}
          {order.payoutReview ? (
            <Notice tone="info" testID="payout-review">
              {t('orders.detail.payoutReview')}
            </Notice>
          ) : null}
        </View>
      </Card>

      {view.error && !shipping ? (
        <Notice tone="error" testID="order-action-error">
          {view.error}
        </Notice>
      ) : null}

      {order.actions.includes('pay') ? (
        <View style={styles.gap}>
          <Body muted>{t('orders.app.payHint')}</Body>
          <Button
            label={t('orders.actions.pay')}
            onPress={() => void view.pay()}
            busy={view.busy === 'pay'}
            testID="order-pay"
          />
        </View>
      ) : null}
      {order.actions.includes('ship') ? (
        <Button
          label={t('orders.ship.title')}
          onPress={() => {
            view.clearError();
            setShipping(true);
          }}
          testID="order-ship"
        />
      ) : null}
      {view.code ? (
        <HandoverCodeCard
          code={view.code}
          busy={view.busy === 'rotate'}
          onRotate={() => void view.rotate()}
        />
      ) : null}
      {order.actions.includes('handover') ? (
        <HandoverEntry
          busy={view.busy === 'handover'}
          error={null}
          onSubmit={(code) => void view.handover(code)}
        />
      ) : null}
      {actKinds(order).map((kind) => (
        <Button
          key={kind}
          label={t(`orders.actions.${kind}`)}
          variant={kind === 'approve' ? 'primary' : 'secondary'}
          onPress={() => confirm(kind)}
          busy={view.busy === kind}
          testID={`order-${kind}`}
        />
      ))}
      {needsSite(order) || order.dispute ? (
        <View style={styles.gap}>
          <Body muted>{t('orders.app.siteHint')}</Body>
          <Button
            label={order.dispute ? t('orders.detail.viewDispute') : t('orders.app.siteContinue')}
            variant="secondary"
            onPress={() => void openBrowserAsync(siteUrl)}
            testID="order-site"
          />
        </View>
      ) : null}

      <Card>
        <View style={styles.gap} testID="order-amounts">
          <Heading>{t('orders.detail.amounts')}</Heading>
          {order.quantity > 1 ? (
            <Line label={t('orders.amounts.quantity')} value={String(order.quantity)} />
          ) : null}
          <Line
            label={deposit ? t('orders.amounts.deposit') : t('orders.amounts.item')}
            value={money(a.item)}
          />
          {seller ? (
            <>
              <Line
                label={t('orders.amounts.commission')}
                value={`−${money(a.sellerCommission)}`}
              />
              {a.sellerShipping.amountMinor > 0 ? (
                <Line label={t('orders.amounts.shipping')} value={`−${money(a.sellerShipping)}`} />
              ) : null}
              <Line label={t('orders.amounts.net')} value={money(a.sellerNet)} strong />
            </>
          ) : (
            <>
              {a.shipping.amountMinor > 0 || a.shippingPayer === 'SELLER' ? (
                <Line
                  label={t('orders.amounts.shipping')}
                  value={
                    a.shippingPayer === 'SELLER'
                      ? t('orders.amounts.freeShipping')
                      : money(a.shipping)
                  }
                />
              ) : null}
              {a.buyerServiceFee.amountMinor > 0 ? (
                <Line label={t('orders.amounts.serviceFee')} value={money(a.buyerServiceFee)} />
              ) : null}
              <Line label={t('orders.amounts.total')} value={money(a.buyerTotal)} strong />
            </>
          )}
        </View>
      </Card>

      {order.shipment ? (
        <Card>
          <View style={styles.gap} testID="order-shipment">
            <Heading>{t('orders.detail.shipment')}</Heading>
            <Body>
              {t(`orders.carriers.${order.shipment.carrier}`)} ·{' '}
              {t(`orders.shipment.${order.shipment.status}`)}
            </Body>
            {order.shipment.shipmentCode ? (
              <Line
                label={t('orders.detail.shipmentCode')}
                value={order.shipment.shipmentCode}
                testID="shipment-code"
                strong
              />
            ) : null}
            {order.shipment.trackingNumber ? (
              <Line
                label={t('orders.detail.trackingNumber')}
                value={order.shipment.trackingNumber}
                testID="tracking-number"
              />
            ) : null}
            {order.shipment.labelUrl ? (
              <Button
                label={t('orders.detail.label')}
                variant="link"
                onPress={() => void openBrowserAsync(order.shipment!.labelUrl!)}
                testID="shipment-label"
              />
            ) : null}
            {order.shipment.events.map((e) => (
              <Body key={`${e.status}-${e.occurredAt}`} muted>
                {t(`orders.shipment.${e.status}`)} · {dateTime(e.occurredAt)}
                {e.location ? ` · ${e.location}` : ''}
              </Body>
            ))}
          </View>
        </Card>
      ) : null}

      {order.address ? (
        <Card>
          <View style={styles.gap} testID="order-address">
            <Heading>{t('orders.detail.address')}</Heading>
            <Body>{order.address.fullName}</Body>
            <Body>{order.address.phone}</Body>
            {order.address.kind === 'POINT' ? (
              <Body>
                {order.address.carrier ? t(`orders.carriers.${order.address.carrier}`) : ''} ·{' '}
                {t('orders.detail.point', { code: order.address.pointCode ?? '' })}
              </Body>
            ) : (
              <Body>
                {[order.address.line, order.address.neighborhood, order.address.postalCode]
                  .filter(Boolean)
                  .join(', ')}
              </Body>
            )}
          </View>
        </Card>
      ) : null}

      <Card>
        <View style={styles.gap} testID="order-events">
          <Heading>{t('orders.detail.history')}</Heading>
          <Body muted>
            {t('orders.events.created')} · {dateTime(order.createdAt)}
          </Body>
          {order.events.map((e) => (
            <Body key={`${e.event}-${e.createdAt}`} muted>
              {t(`orders.events.${e.event}`)} · {dateTime(e.createdAt)}
            </Body>
          ))}
        </View>
      </Card>

      <ShipSheet
        visible={shipping}
        carriers={cod ? config.cashOnDelivery.carriers : config.shipping.carriers}
        platformOnly={cod}
        busy={view.busy === 'ship'}
        error={shipping ? view.error : null}
        onSubmit={(input) =>
          void view.ship(input).then((done) => {
            if (done !== null) setShipping(false);
          })
        }
        onClose={() => setShipping(false)}
      />
      <Button
        label={t('orders.detail.back')}
        variant="link"
        onPress={() => router.back()}
        testID="order-back"
      />
    </ScrollView>
  );
}

/** İlerleme adımları; kapanmış veya adımlarda olmayan durumda gösterilmez. */
function Progress({ order }: { readonly order: OrderDetail }) {
  const { t } = useTranslation();
  const palette = usePalette();
  const steps = orderSteps(order.fulfillment);
  const current = steps.indexOf(order.status);
  if (current < 0) return null;
  return (
    <View
      style={styles.steps}
      accessibilityLabel={t('orders.detail.progress')}
      testID="order-progress"
    >
      {steps.map((step, index) => {
        const done = index <= current;
        return (
          <View key={step} style={styles.step}>
            <View
              style={[styles.bar, { backgroundColor: done ? palette.trust : palette.border }]}
            />
            <Text
              style={[TYPE.small, { color: done ? palette.foreground : palette.mutedForeground }]}
              numberOfLines={1}
            >
              {t(`orders.step.${stepKey(order.fulfillment, step)}`)}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

function Line({
  label,
  value,
  strong,
  testID,
}: {
  readonly label: string;
  readonly value: string;
  readonly strong?: boolean;
  readonly testID?: string;
}) {
  const palette = usePalette();
  const weight = strong ? '700' : '400';
  return (
    <View style={styles.line}>
      <Text style={[TYPE.body, styles.flex, { color: palette.foreground, fontWeight: weight }]}>
        {label}
      </Text>
      <Text
        style={[TYPE.body, { color: palette.foreground, fontWeight: weight }]}
        selectable
        testID={testID}
      >
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { padding: SPACE.lg, gap: SPACE.lg },
  gap: { gap: SPACE.sm },
  line: { flexDirection: 'row', gap: SPACE.md },
  steps: { flexDirection: 'row', gap: SPACE.xs },
  step: { flex: 1, gap: SPACE.xs },
  bar: { height: 4, borderRadius: 2 },
});
