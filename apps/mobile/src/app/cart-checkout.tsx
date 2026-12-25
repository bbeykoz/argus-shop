import { formatMoney } from '@argus/i18n';
import { randomUUID } from 'expo-crypto';
import { router } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CartTotals } from '../components/cart/cart-totals';
import { AddressCard } from '../components/orders/address-card';
import { StandingNote } from '../components/standing-banner';
import { Body, Button, Loading, Notice, Screen } from '../components/ui';
import type { CartView, CheckoutGroupView } from '../lib/api/cart-types';
import { useCart } from '../lib/cart';
import {
  addressBody,
  effectiveAddress,
  EMPTY_ADDRESS,
  KYC_REQUIRED,
  type AddressDraft,
} from '../lib/checkout';
import { formErrors, NO_ERRORS, type FormErrors } from '../lib/form';
import { safeRedirectUrl } from '../lib/orders';
import { usePreferences } from '../lib/preferences';
import { useSession } from '../lib/session';
import { isBlocked } from '@argus/types';

/**
 * Sepetin tek ödemesi (ADR-0100): tek adres, tek düğme. Alıcının gördüğü toplam gönderilir;
 * sepet değiştiyse (409) sipariş açılmaz, güncel tutar gösterilir ve yeniden onaylanır.
 */
export default function CartCheckoutScreen() {
  const { t } = useTranslation();
  const { api, me } = useSession();
  const { locale } = usePreferences();
  const { load, mode, retry } = useCart();
  const [cart, setCart] = useState<CartView | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [address, setAddress] = useState<AddressDraft>(EMPTY_ADDRESS);
  const [errors, setErrors] = useState<FormErrors>(NO_ERRORS);
  const [needsPhone, setNeedsPhone] = useState(false);
  const [busy, setBusy] = useState(false);
  const key = useRef(randomUUID());
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    const result = await load();
    if (!alive.current) return;
    if (result.ok) setCart(result.view);
    setFailed(result.ok ? null : result.message);
  }, [load]);
  useEffect(() => {
    if (mode === 'member') void refresh();
  }, [mode, refresh]);

  const unavailable = mode === 'unavailable';
  if (unavailable || (mode === 'member' && failed && !cart)) {
    return (
      <Screen testID="cart-checkout">
        <Notice tone="error">{unavailable ? t('cart.unavailableNow') : failed}</Notice>
        <Button
          label={t('states.retry')}
          variant="secondary"
          onPress={() => void (unavailable ? retry() : refresh())}
        />
      </Screen>
    );
  }
  if (!cart || !me) return <Loading />;
  if (cart.stores.length === 0) {
    return (
      <Screen testID="cart-checkout">
        <Notice tone="info">{t('payment:errors.cartEmpty')}</Notice>
        <Button label={t('cart.openCart')} onPress={() => router.replace('/cart')} />
      </Screen>
    );
  }

  const carriers = cart.pointDelivery.enabled ? cart.pointDelivery.carriers : [];
  const shown = effectiveAddress(address, carriers);

  const submit = async () => {
    setBusy(true);
    setErrors(NO_ERRORS);
    const result = await api.request<{
      group: CheckoutGroupView;
      checkout: { redirectUrl: string } | null;
    }>('/v1/cart/checkout', {
      method: 'POST',
      headers: { 'Idempotency-Key': key.current },
      body: {
        expectedTotalMinor: cart.totals.total.amountMinor,
        ...(cart.needsAddress ? { address: addressBody(shown) } : {}),
      },
    });
    if (!alive.current) return;
    if (!result.ok) {
      if (result.error.status === 409) await refresh();
      if (!alive.current) return;
      setErrors(formErrors(result.error, t));
      setNeedsPhone(result.error.code === KYC_REQUIRED);
      setBusy(false);
      return;
    }
    const { group, checkout } = result.data;
    const url = checkout ? safeRedirectUrl(checkout.redirectUrl) : null;
    if (url) await openBrowserAsync(url);
    if (!alive.current) return;
    router.replace({ pathname: '/cart-order/[id]', params: { id: group.id } });
  };

  let form;
  if (isBlocked(me.status, 'buy')) form = <StandingNote />;
  else if (me.kycLevel < 1 || needsPhone) {
    form = (
      <>
        <Notice tone="info">{t('cart.checkout.phone')}</Notice>
        <Button
          label={t('orders.checkout.verify')}
          onPress={() => {
            setNeedsPhone(false);
            router.push('/phone');
          }}
          testID="cart-verify-phone"
        />
      </>
    );
  } else {
    form = (
      <>
        {cart.needsAddress ? (
          <AddressCard
            address={shown}
            carriers={carriers}
            errors={errors.fields}
            hint={t('cart.checkout.address')}
            onChange={(patch) => setAddress((draft) => ({ ...draft, ...patch }))}
          />
        ) : null}
        {errors.message ? (
          <Notice tone="error" testID="cart-checkout-error">
            {errors.message}
          </Notice>
        ) : null}
        <Button
          label={t('orders.checkout.pay', { amount: formatMoney(cart.totals.total, locale) })}
          onPress={() => void submit()}
          busy={busy}
          testID="cart-pay"
        />
        <Body muted>{t('orders.checkout.cardNote')}</Body>
      </>
    );
  }
  return (
    <Screen testID="cart-checkout">
      <CartTotals cart={cart} />
      {form}
    </Screen>
  );
}
