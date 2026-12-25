'use client';

import { Alert } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { forgetDroppedAction } from '../../server/actions/cart';
import { announceCart } from './cart-events';

/**
 * Ziyaretçinin sepetinden satıştan kalkan ürünler: sayısı söylenir ve çerezden silinir. Bilgi,
 * sayfa silmeden sonra yeniden çizilse de durur.
 */
export function CartDropped({ ids }: { readonly ids: readonly string[] }) {
  const t = useTranslations('web.cart');
  const [shown, setShown] = useState(ids.length);
  if (ids.length > 0 && ids.length !== shown) setShown(ids.length);
  const key = ids.join(',');
  useEffect(() => {
    if (!key) return;
    void forgetDroppedAction(key.split(',')).then((result) => {
      if (result.status === 'success' && result.data !== undefined) {
        announceCart({ count: result.data });
      }
    });
  }, [key]);
  if (shown === 0) return null;
  return (
    <Alert tone="info" role="status" data-testid="cart-dropped">
      {t('dropped', { count: shown })}
    </Alert>
  );
}
