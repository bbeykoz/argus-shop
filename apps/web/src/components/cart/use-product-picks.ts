'use client';

import { useEffect, useState } from 'react';
import { newPick, withOptions, type PickProduct, type ProductPick } from '../../lib/product-picks';
import type { VariantAxis } from '../../lib/variants';
import { productOptionsAction } from '../../server/actions/product-options';

/** Bağlantı koparsa ürün "alınamıyor" görünür; çıkarıp yeniden eklemek bir daha dener. */
const loadOptions = (id: string) => productOptionsAction(id).catch(() => null);

/** Seçilen ürünler; beden ve renk seçenekleri ürün seçilince istenir. */
export function useProductPicks<P extends PickProduct>(initial?: P) {
  const [picks, setPicks] = useState<readonly ProductPick<P>[]>(() =>
    initial ? [newPick(initial)] : [],
  );
  const initialId = initial?.id;
  useEffect(() => {
    if (!initialId) return;
    let closed = false;
    void loadOptions(initialId).then((found) => {
      if (!closed) setPicks((now) => changed(now, initialId, (pick) => withOptions(pick, found)));
    });
    return () => {
      closed = true;
    };
  }, [initialId]);
  return {
    picks,
    add: (product: P) => {
      setPicks((now) =>
        now.some((pick) => pick.product.id === product.id) ? now : [...now, newPick(product)],
      );
      void loadOptions(product.id).then((found) =>
        setPicks((now) => changed(now, product.id, (pick) => withOptions(pick, found))),
      );
    },
    remove: (id: string) => setPicks((now) => now.filter((pick) => pick.product.id !== id)),
    choose: (id: string, axis: VariantAxis, value: string) =>
      setPicks((now) =>
        changed(now, id, (pick) => ({ ...pick, selection: { ...pick.selection, [axis]: value } })),
      ),
  };
}

const changed = <P extends PickProduct>(
  picks: readonly ProductPick<P>[],
  id: string,
  change: (pick: ProductPick<P>) => ProductPick<P>,
) => picks.map((pick) => (pick.product.id === id ? change(pick) : pick));
