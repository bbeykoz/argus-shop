'use client';

import { Card } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { IDLE, type FormState } from '@argus/bff';
import { setStockAction } from '../../server/actions/digital';
import { FormAlert, SubmitButton, TextField } from '../form-parts';

/**
 * Elle teslimli dijital ilanın (ADR-0039) veya mağaza ürününün (ADR-0101) stoğu: her siparişte
 * adet kadar düşer; stok ve açık sipariş kalmayınca ilan kapanır.
 */
export function StockForm({
  listingId,
  stock,
  max,
  store = false,
}: {
  readonly listingId: string;
  readonly stock: number | null;
  readonly max: number;
  /** Fiziksel mağaza ürünü: açıklama metni buna göre. */
  readonly store?: boolean;
}) {
  const t = useTranslations('web.digital.stock');
  const [state, action] = useActionState(
    setStockAction.bind(null, listingId, max, stock),
    IDLE as FormState,
  );
  return (
    <Card className="flex flex-col gap-3" data-testid="stock-form">
      <h2 className="font-semibold">{t('title')}</h2>
      <p className="text-sm text-muted-foreground">{store ? t('storeHint') : t('hint')}</p>
      {stock !== null ? (
        <p className="text-sm font-semibold" data-testid="stock-current">
          {t('current', { count: stock })}
        </p>
      ) : null}
      <form action={action} className="flex flex-col gap-3">
        <TextField
          name="stock"
          label={t('label')}
          state={state}
          inputMode="numeric"
          pattern="\d*"
          defaultValue={stock === null ? '' : String(stock)}
          required
          className="max-w-40"
          data-testid="stock-input"
        />
        <FormAlert state={state} />
        <SubmitButton className="self-start" data-testid="stock-submit">
          {t('save')}
        </SubmitButton>
      </form>
    </Card>
  );
}
