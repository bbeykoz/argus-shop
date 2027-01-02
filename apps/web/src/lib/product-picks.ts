import { cartRef } from '@argus/types';
import type { Money } from './orders';
import {
  chosenVariant,
  initialSelection,
  type ListingVariants,
  type VariantSelection,
} from './variants';

/** Birlikte sepete eklenecek ürünlerin seçimi (çoklu alım paketi). */

export interface PickProduct {
  readonly id: string;
  readonly title: string;
  readonly cover: string | null;
  readonly price: Money;
}

export interface ProductPick<P extends PickProduct = PickProduct> {
  readonly product: P;
  /** Beden ve renk seçenekleri; seçeneksiz üründe null. */
  readonly options: 'loading' | 'gone' | ListingVariants | null;
  readonly selection: VariantSelection;
}

export const newPick = <P extends PickProduct>(product: P): ProductPick<P> => ({
  product,
  options: 'loading',
  selection: {},
});

export const withOptions = <P extends PickProduct>(
  pick: ProductPick<P>,
  found: { readonly variants: ListingVariants | null } | null,
): ProductPick<P> => ({
  ...pick,
  options: found ? found.variants : 'gone',
  selection: found?.variants ? initialSelection(found.variants) : {},
});

/** Seçilen bedenin fiyatı; seçilmediyse ürünün fiyatı (ADR-0152). */
export const pickPrice = ({ product, options, selection }: ProductPick): Money =>
  (options && typeof options === 'object' ? chosenVariant(options, selection)?.price : null) ??
  product.price;

/** Sepet satırının kimliği; seçenek bekleniyorsa veya seçilen birleşim tükendiyse null. */
export function pickRef({ product, options, selection }: ProductPick): string | null {
  if (options === 'loading' || options === 'gone') return null;
  if (options === null) return cartRef({ listingId: product.id });
  const variant = chosenVariant(options, selection);
  return variant && variant.max > 0
    ? cartRef({ listingId: product.id, variantId: variant.id })
    : null;
}
