import { formatDateTime, formatMoney } from '@argus/i18n';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CartLineView } from '../components/cart/cart-line';
import { CartTotals } from '../components/cart/cart-totals';
import { WelcomeCard } from '../components/cart/welcome-card';
import { Body, Button, Card, Heading, Loading, Notice, Screen } from '../components/ui';
import type { CartLine, CartView } from '../lib/api/cart-types';
import { useCart, type CartError } from '../lib/cart';
import { deviceTimeZone } from '../lib/messaging';
import { usePreferences } from '../lib/preferences';
import { SPACE, TYPE, usePalette } from '../theme';

const UNDO_MS = 6_000;

/**
 * Sepet (giydirme d5, ADR-0103): mağazaya göre gruplu ürünler, fiyat değişimi, alınamayanlar,
 * ödeme bekleyen sepetler ve altta sabit toplam. Ziyaretçi de kullanır; ödeme giriş ister.
 */
export default function CartScreen() {
  const { t } = useTranslation();
  const cart = useCart();
  const { mode, load } = cart;
  const [view, setView] = useState<CartView | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [error, setError] = useState<CartError>(null);
  const [busy, setBusy] = useState(false);
  const [removed, setRemoved] = useState<CartLine | null>(null);
  const seq = useRef(0);

  const refresh = useCallback(async () => {
    const mine = ++seq.current;
    const result = await load();
    // Yalnızca son isteğin yanıtı geçerli.
    if (mine !== seq.current) return;
    if (result.ok) {
      setView(result.view);
      setFailed(null);
    } else setFailed(result.message);
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      if (mode === 'guest' || mode === 'member') void refresh();
    }, [mode, refresh]),
  );

  useEffect(() => {
    if (!removed) return;
    const timer = setTimeout(() => setRemoved(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [removed]);

  const run = async (action: () => Promise<CartError>, undo: CartLine | null = null) => {
    setBusy(true);
    setError(null);
    setRemoved(null);
    const problem = await action();
    await refresh();
    setBusy(false);
    setError(problem);
    // Alınamayan ürün geri eklenemez: geri alma sunulmaz.
    if (!problem && undo && !undo.reason) setRemoved(undo);
  };

  if (mode === 'other') {
    return (
      <Screen testID="cart-screen">
        <Notice tone="info" testID="cart-other-market">
          {t('cart.otherMarket')}
        </Notice>
      </Screen>
    );
  }
  if (mode === 'unavailable') {
    return (
      <Screen testID="cart-screen">
        <Failure message={t('cart.unavailableNow')} onRetry={() => void cart.retry()} />
      </Screen>
    );
  }
  if (mode === 'loading' || (!view && !failed)) return <Loading />;
  if (!view) {
    return (
      <Screen testID="cart-screen">
        <Failure message={failed ?? t('cart.unavailableNow')} onRetry={() => void refresh()} />
      </Screen>
    );
  }

  const lines = view.stores.flatMap((store) => store.items);
  const line = (item: CartLine) => (
    <CartLineView
      key={item.listingId}
      line={item}
      busy={busy}
      onQuantity={(quantity) => void run(() => cart.setQuantity(item.listingId, quantity))}
      onRemove={() => void run(() => cart.remove(item.listingId), item)}
    />
  );
  return (
    <View style={styles.flex}>
      <Screen testID="cart-screen">
        <WelcomeCard covers={lines.flatMap((item) => (item.cover ? [item.cover] : []))} />
        {/* Ekrandaki sepet eski olabilir: sessizce geçilmez. */}
        {failed ? <Failure message={failed} onRetry={() => void refresh()} /> : null}
        {view.dropped?.length ? (
          <Notice tone="info" testID="cart-dropped">
            {t('cart.dropped', { count: view.dropped.length })}
          </Notice>
        ) : null}
        {error ? (
          <Notice tone="error" testID="cart-action-error">
            {error}
          </Notice>
        ) : null}
        {view.pending.map((group) => (
          <Pending key={group.id} group={group} />
        ))}
        {view.count === 0 ? (
          <Card>
            <Heading>{t('cart.empty.title')}</Heading>
            <Body muted testID="cart-empty">
              {t('cart.empty.hint')}
            </Body>
            <Button
              label={t('tabs.discover')}
              onPress={() => router.navigate('/')}
              testID="cart-discover"
            />
          </Card>
        ) : null}
        {view.stores.map((store) => (
          <Card key={store.slug}>
            <Button
              label={store.name}
              variant="link"
              onPress={() =>
                router.push({ pathname: '/store/[slug]', params: { slug: store.slug } })
              }
            />
            {store.items.map(line)}
          </Card>
        ))}
        {view.unavailable.length > 0 ? (
          <Card>
            <Heading>{t('cart.unavailable')}</Heading>
            {view.unavailable.map(line)}
          </Card>
        ) : null}
        {lines.length > 0 ? <CartTotals cart={view} /> : null}
        {lines.length > 0 && mode === 'guest' ? <Body muted>{t('cart.guestHint')}</Body> : null}
      </Screen>
      {removed ? (
        <Undo
          title={removed.title}
          busy={busy}
          onUndo={() => void run(() => cart.add(removed.listingId, removed.quantity))}
        />
      ) : null}
      {lines.length > 0 ? <PayBar cart={view} guest={mode === 'guest'} busy={busy} /> : null}
    </View>
  );
}

function Failure({ message, onRetry }: { readonly message: string; readonly onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <>
      <Notice tone="error" testID="cart-error">
        {message}
      </Notice>
      <Button label={t('states.retry')} variant="secondary" onPress={onRetry} testID="cart-retry" />
    </>
  );
}

function Pending({ group }: { readonly group: CartView['pending'][number] }) {
  const { t } = useTranslation();
  const { locale } = usePreferences();
  const timeZone = useMemo(deviceTimeZone, []);
  return (
    <Card>
      <Heading>
        {`${t('cart.pending.title', { count: group.count })} · ${formatMoney(group.total, locale)}`}
      </Heading>
      <Body muted>
        {t('cart.pending.hint', {
          date: formatDateTime(new Date(group.deadline), locale, timeZone),
        })}
      </Body>
      <Button
        label={t('cart.pending.cta')}
        onPress={() => router.push({ pathname: '/cart-order/[id]', params: { id: group.id } })}
        testID="cart-pending"
      />
    </Card>
  );
}

function Undo({
  title,
  busy,
  onUndo,
}: {
  readonly title: string;
  readonly busy: boolean;
  readonly onUndo: () => void;
}) {
  const { t } = useTranslation();
  const palette = usePalette();
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[styles.bar, { backgroundColor: palette.muted, borderTopColor: palette.border }]}
    >
      <Text style={[TYPE.small, styles.flex, { color: palette.foreground }]} numberOfLines={2}>
        {t('cart.removed', { title })}
      </Text>
      <Button
        label={t('cart.undo')}
        variant="secondary"
        busy={busy}
        onPress={onUndo}
        testID="cart-undo"
      />
    </View>
  );
}

function PayBar({
  cart,
  guest,
  busy,
}: {
  readonly cart: CartView;
  readonly guest: boolean;
  readonly busy: boolean;
}) {
  const { t } = useTranslation();
  const palette = usePalette();
  const { locale } = usePreferences();
  return (
    <SafeAreaView edges={['bottom']} style={{ backgroundColor: palette.card }}>
      <View style={[styles.bar, { borderTopColor: palette.border }]}>
        <Text style={[TYPE.heading, styles.flex, { color: palette.accent }]}>
          {formatMoney(cart.totals.total, locale)}
        </Text>
        <Button
          label={t(guest ? 'cart.approveGuest' : 'cart.approve')}
          disabled={busy}
          onPress={() => router.push(guest ? '/login' : '/cart-checkout')}
          testID="cart-approve"
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.md,
    paddingHorizontal: SPACE.lg,
    paddingVertical: SPACE.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
