'use client';

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import {
  chosenVariant,
  initialSelection,
  missingAxis,
  selectionPrice,
  type ListingVariants,
  type VariantAxis,
  type VariantItem,
  type VariantSelection,
} from '../../lib/variants';

export const VARIANT_PICKER_ID = 'variant-picker';

interface VariantChoice {
  readonly view: ListingVariants;
  readonly selection: VariantSelection;
  readonly choose: (axis: VariantAxis, value: string) => void;
  /** Seçilen ve stokta olan seçenek; yoksa null. */
  readonly variant: VariantItem | null;
  /** Seçime göre fiyat (ADR-0152). */
  readonly price: ReturnType<typeof selectionPrice>;
  /** Seçim tamam ama bu birleşim tükendi veya satılmıyor. */
  readonly soldOut: boolean;
  /** Alıcı seçmeden almak istedi: eksik eksen işaretlenir. */
  readonly asked: boolean;
  /** Seçiciye götürür ve eksik ekseni işaretler. */
  readonly ask: () => void;
}

const Context = createContext<VariantChoice | null>(null);

/** Sayfadaki bütün satın alma düğmeleri aynı seçimi kullanır (ADR-0138). */
export function VariantProvider({
  view,
  children,
}: {
  readonly view: ListingVariants;
  readonly children: ReactNode;
}) {
  const [selection, setSelection] = useState<VariantSelection>(() => initialSelection(view));
  const [asked, setAsked] = useState(false);
  const ask = useCallback(() => {
    setAsked(true);
    const picker = document.getElementById(VARIANT_PICKER_ID);
    picker?.scrollIntoView({ block: 'center' });
    const axis = missingAxis(view, selection)?.key ?? view.axes[0]?.key;
    picker
      ?.querySelector<HTMLInputElement>(`input[name="variant-${axis}"]`)
      ?.focus({ preventScroll: true });
  }, [selection, view]);
  const value = useMemo<VariantChoice>(() => {
    const found = chosenVariant(view, selection);
    const variant = found && found.max > 0 ? found : null;
    return {
      view,
      selection,
      choose: (axis, next) => setSelection((now) => ({ ...now, [axis]: next })),
      variant,
      price: selectionPrice(view, selection),
      soldOut: variant === null && missingAxis(view, selection) === null,
      asked,
      ask,
    };
  }, [ask, asked, selection, view]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

/** Seçeneksiz üründe null. */
export const useVariantChoice = (): VariantChoice | null => useContext(Context);
