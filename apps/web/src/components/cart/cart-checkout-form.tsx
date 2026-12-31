'use client';

import { IDLE, type FormState } from '@argus/bff';
import type { Carrier } from '@argus/config';
import { Card } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState, type ReactNode } from 'react';
import type { AddressBookView } from '../../lib/addresses';
import type { PlaceView } from '../../lib/listing-api';
import type { QuoteResult } from '../../lib/orders';
import { cartCheckoutAction } from '../../server/actions/cart';
import { FormAlert, SubmitButton } from '../form-parts';
import { AddressCard } from '../orders/address-card';
import { EscrowSteps } from '../orders/escrow-steps';

/**
 * Sepetin ödeme formu: solda tek adres, sağda ekranda kalan özet ve tek düğme. Düğmedeki tutar tahsil edilecek tutardır; sepet
 * değiştiyse sipariş açılmaz, sayfa güncel tutarla yenilenir ve hata mesajı görünür.
 */
export function CartCheckoutForm({
  idempotencyKey,
  totalMinor,
  totalText,
  coupon,
  needsAddress,
  book,
  regions,
  pointCarriers,
  postalCode,
  summary,
}: {
  readonly idempotencyKey: string;
  readonly totalMinor: number;
  readonly totalText: string;
  /** Geçen kupon; geçmeyen kupon gönderilmez. */
  readonly coupon: string | null;
  /** Yalnızca dijital üründen oluşan sepette adres sorulmaz. */
  readonly needsAddress: boolean;
  /** Alıcının kayıtlı adresleri. */
  readonly book: AddressBookView;
  readonly regions: readonly PlaceView[];
  readonly pointCarriers: readonly Carrier[];
  readonly postalCode: QuoteResult['postalCode'];
  /** Mağazalara göre ürünler ve tutar dökümü (sunucuda çizilir). */
  readonly summary: ReactNode;
}) {
  const t = useTranslations('web.cart');
  const tOrders = useTranslations('web.orders');
  const [state, action] = useActionState(cartCheckoutAction, IDLE as FormState);
  return (
    <form
      action={action}
      className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_23rem]"
      data-testid="cart-checkout-form"
    >
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <input type="hidden" name="expectedTotalMinor" value={totalMinor} />
      {coupon ? <input type="hidden" name="coupon" value={coupon} /> : null}
      <input type="hidden" name="needsAddress" value={needsAddress ? '1' : '0'} />
      {needsAddress ? (
        <AddressCard
          book={book}
          state={state}
          regions={regions}
          pointCarriers={pointCarriers}
          postalCode={postalCode}
          hint={t('checkout.address')}
        />
      ) : (
        <Card className="text-sm" data-testid="cart-checkout-digital">
          {t('checkout.digitalOnly')}
        </Card>
      )}
      <div className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-6">
        {summary}
        <FormAlert state={state} />
        <SubmitButton variant="trust" size="lg" data-testid="cart-pay">
          {tOrders('checkout.pay', { amount: totalText })}
        </SubmitButton>
        <EscrowSteps />
      </div>
    </form>
  );
}
