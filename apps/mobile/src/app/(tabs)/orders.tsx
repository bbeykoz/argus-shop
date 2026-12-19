import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { Chip } from '../../components/chip';
import { OrderRow } from '../../components/orders/order-row';
import { StandingBanner } from '../../components/standing-banner';
import { Body, Button, Loading, Notice, Screen, Title } from '../../components/ui';
import type { OrderRole } from '../../lib/api/order-types';
import { deviceTimeZone } from '../../lib/messaging';
import { usePreferences } from '../../lib/preferences';
import { useSession } from '../../lib/session';
import { useOrders } from '../../lib/use-orders';
import { SPACE, usePalette } from '../../theme';

const ROLES: readonly OrderRole[] = ['buyer', 'seller'];

/**
 * Siparişler sekmesi (ADR-0075): Güvenli Öde ile alınan ve satılan ürünler. Sırası gelen sipariş
 * işaretlenir; sekmeye her dönüşte tazelenir.
 */
export default function OrdersTab() {
  const { t } = useTranslation();
  const palette = usePalette();
  const { status } = useSession();
  const { locale } = usePreferences();
  const signedIn = status === 'signedIn';
  const [role, setRole] = useState<OrderRole>('buyer');
  const orders = useOrders(role, signedIn);
  const timeZone = useMemo(deviceTimeZone, []);
  const { reload } = orders;

  const focusedBefore = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (focusedBefore.current && signedIn) reload();
      focusedBefore.current = true;
    }, [signedIn, reload]),
  );

  if (!signedIn) {
    return (
      <Screen testID="tab-screen-orders">
        <Title>{t('orders.list.title')}</Title>
        <Notice tone="info">{t('orders.app.signIn')}</Notice>
        <Button
          label={t('account.login')}
          onPress={() => router.push('/login')}
          testID="orders-login"
        />
      </Screen>
    );
  }

  return (
    <View style={[styles.flex, { backgroundColor: palette.background }]} testID="tab-screen-orders">
      <FlatList
        data={orders.status === 'loading' ? [] : orders.items}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <OrderRow
            order={item}
            locale={locale}
            timeZone={timeZone}
            onPress={() => router.push({ pathname: '/order/[id]', params: { id: item.id } })}
          />
        )}
        refreshControl={
          <RefreshControl refreshing={orders.refreshing} onRefresh={orders.refresh} />
        }
        onEndReached={orders.loadMore}
        onEndReachedThreshold={0.5}
        ListHeaderComponent={
          <View style={styles.header}>
            <StandingBanner />
            <View style={styles.tabs} accessibilityRole="tablist">
              {ROLES.map((tab) => (
                <Chip
                  key={tab}
                  label={t(`orders.list.role.${tab}`)}
                  active={role === tab}
                  onPress={() => setRole(tab)}
                  testID={`orders-tab-${tab}`}
                />
              ))}
            </View>
            {orders.message ? (
              <Notice tone="error" testID="orders-error">
                {orders.message}
              </Notice>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          orders.status === 'loading' ? (
            <View style={styles.pad}>
              <Loading />
            </View>
          ) : orders.status === 'ready' ? (
            <View style={styles.pad} testID="orders-empty">
              <Body muted>{t(`orders.list.empty.${role}`)}</Body>
            </View>
          ) : undefined
        }
        ListFooterComponent={orders.loadingMore ? <Loading /> : undefined}
        testID="orders-list"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { padding: SPACE.lg, gap: SPACE.md },
  tabs: { flexDirection: 'row', gap: SPACE.sm },
  pad: { padding: SPACE.lg, gap: SPACE.md },
});
