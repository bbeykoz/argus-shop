import { formatMoney } from '@argus/i18n';
import type { Locale } from '@argus/types';
import { getTranslations } from 'next-intl/server';
import type { CartView } from '../../lib/cart';

/** Sepetin tutar dökümü; tutarlar API'nin hesabıdır. */
export async function CartTotals({
  totals,
  locale,
}: {
  readonly totals: CartView['totals'];
  readonly locale: Locale;
}) {
  const t = await getTranslations('web.cart');
  const tAmounts = await getTranslations('web.orders.amounts');
  const rows = [
    [t('items'), totals.items],
    ...(totals.multiBuy.amountMinor > 0
      ? [
          [
            tAmounts('multiBuy'),
            { ...totals.multiBuy, amountMinor: -totals.multiBuy.amountMinor },
          ] as const,
        ]
      : []),
    ...(totals.discount.amountMinor > 0
      ? [
          [
            tAmounts('coupon'),
            { ...totals.discount, amountMinor: -totals.discount.amountMinor },
          ] as const,
        ]
      : []),
    ...(totals.shipping.amountMinor > 0 ? [[tAmounts('shipping'), totals.shipping] as const] : []),
    ...(totals.serviceFee.amountMinor > 0
      ? [[tAmounts('serviceFee'), totals.serviceFee] as const]
      : []),
  ] as const;
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-sm">
      {rows.map(([label, amount]) => (
        <div key={label} className="col-span-2 grid grid-cols-subgrid">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="text-right tabular-nums">{formatMoney(amount, locale)}</dd>
        </div>
      ))}
      <div className="col-span-2 grid grid-cols-subgrid items-baseline border-t border-border pt-2">
        <dt className="font-semibold">{tAmounts('total')}</dt>
        <dd
          className="text-right text-2xl font-extrabold tabular-nums text-price"
          data-testid="cart-total"
        >
          {formatMoney(totals.total, locale)}
        </dd>
      </div>
    </dl>
  );
}
