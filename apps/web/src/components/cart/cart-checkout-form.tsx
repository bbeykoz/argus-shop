'use client';

import { IDLE, type FormState } from '@argus/bff';
import type { Carrier } from '@argus/config';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import type { PlaceView } from '../../lib/listing-api';
import type { QuoteResult } from '../../lib/orders';
import { cartCheckoutAction } from '../../server/actions/cart';
import { FormAlert, SubmitButton } from '../form-parts';
import { AddressCard } from '../orders/address-card';

/**
 * Sepetin ödeme formu: tek adres, tek düğme. Düğmedeki tutar tahsil edilecek tutardır; sepet
 * değiştiyse sipariş açılmaz, sayfa güncel tutarla yenilenir ve hata mesajı görünür.
 */
export function CartCheckoutForm({
  idempotencyKey,
  totalMinor,
  totalText,
  needsAddress,
  regions,
  pointCarriers,
  postalCode,
}: {
  readonly idempotencyKey: string;
  readonly totalMinor: number;
  readonly totalText: string;
  /** Yalnızca dijital üründen oluşan sepette adres sorulmaz. */
  readonly needsAddress: boolean;
  readonly regions: readonly PlaceView[];
  readonly pointCarriers: readonly Carrier[];
  readonly postalCode: QuoteResult['postalCode'];
}) {
  const t = useTranslations('web.cart');
  const tOrders = useTranslations('web.orders');
  const [state, action] = useActionState(cartCheckoutAction, IDLE as FormState);
  return (
    <form action={action} className="flex flex-col gap-4" data-testid="cart-checkout-form">
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <input type="hidden" name="expectedTotalMinor" value={totalMinor} />
      <input type="hidden" name="needsAddress" value={needsAddress ? '1' : '0'} />
      {needsAddress ? (
        <AddressCard
          state={state}
          regions={regions}
          pointCarriers={pointCarriers}
          postalCode={postalCode}
          hint={t('checkout.address')}
        />
      ) : null}
      <FormAlert state={state} />
      <SubmitButton variant="trust" size="lg" data-testid="cart-pay">
        {tOrders('checkout.pay', { amount: totalText })}
      </SubmitButton>
    </form>
  );
}
