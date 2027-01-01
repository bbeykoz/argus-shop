import {
  OUTFIT_OPTIONAL,
  OUTFIT_SLOTS,
  OUTFIT_STYLES,
  OUTFITS,
  type MultiBuyRule,
  type OutfitSlot,
  type OutfitStyle,
} from '@argus/config';
import { isUuid } from './listing-api';
import { bundleOf } from './multi-buy';
import type { PickProduct } from './product-picks';

/** Kombin yap (ADR-0145). Kombin adrestedir: paylaşılan bağlantı aynı parçaları açar. */

export interface OutfitProduct extends PickProduct {
  readonly slug: string;
  readonly store: { readonly slug: string; readonly name: string } | null;
}

export interface OutfitRail {
  readonly slot: OutfitSlot;
  readonly products: readonly OutfitProduct[];
}

export type OutfitPicks = Readonly<Partial<Record<OutfitSlot, string>>>;

export interface OutfitState {
  readonly style: OutfitStyle;
  readonly picks: OutfitPicks;
  /** Kombinden çıkarılan isteğe bağlı parçalar. */
  readonly without: readonly OutfitSlot[];
}

export function outfitState(query: Readonly<Record<string, unknown>>): OutfitState {
  const without = typeof query.without === 'string' ? query.without.split(',') : [];
  return {
    style: OUTFIT_STYLES.find((style) => style === query.for) ?? 'women',
    picks: Object.fromEntries(
      OUTFIT_SLOTS.flatMap((slot) => {
        const id = query[slot];
        return typeof id === 'string' && isUuid(id) ? [[slot, id]] : [];
      }),
    ),
    without: OUTFIT_OPTIONAL.filter((slot) => without.includes(slot)),
  };
}

export const outfitQuery = ({ style, picks, without }: OutfitState): Record<string, string> => ({
  for: style,
  ...picks,
  ...(without.length > 0 ? { without: without.join(',') } : {}),
});

/** Kombindeki ürünler, gösterim sırasıyla. */
export const outfitProducts = (
  rails: readonly OutfitRail[],
  { picks, without }: Pick<OutfitState, 'picks' | 'without'>,
): readonly { readonly slot: OutfitSlot; readonly product: OutfitProduct }[] =>
  rails.flatMap(({ slot, products }) => {
    const product = products.find(({ id }) => id === picks[slot]);
    return product && !without.includes(slot) ? [{ slot, product }] : [];
  });

export const priceOf = (items: readonly { readonly product: PickProduct }[]): number =>
  items.reduce((sum, { product }) => sum + product.price.amountMinor, 0);

/** En ucuz ve en pahalı kombin: bütçe çubuğunun uçları. */
export function priceRange(
  rails: readonly OutfitRail[],
  without: readonly OutfitSlot[],
): { readonly min: number; readonly max: number } {
  const prices = rails
    .filter(({ slot }) => !without.includes(slot))
    .map(({ products }) => products.map(({ price }) => price.amountMinor));
  return {
    min: prices.reduce((sum, row) => sum + Math.min(...row), 0),
    max: prices.reduce((sum, row) => sum + Math.max(...row), 0),
  };
}

const TRIES = 200;

/**
 * "Şaşırt beni": kilitli parçalar kalır, diğerleri bütçeye sığan rastgele bir kombinle değişir.
 * Denemelerde bütçeye sığan çıkmazsa serbest parçaların en ucuzları seçilir.
 */
export function shuffleOutfit(
  rails: readonly OutfitRail[],
  state: Pick<OutfitState, 'picks' | 'without'>,
  {
    locked,
    budget,
    random = Math.random,
  }: {
    readonly locked: ReadonlySet<OutfitSlot>;
    readonly budget: number | null;
    readonly random?: () => number;
  },
): OutfitPicks {
  const free = rails.filter(({ slot }) => !locked.has(slot) && !state.without.includes(slot));
  const fixed = priceOf(
    outfitProducts(rails, state).filter(({ slot }) => !free.some((rail) => rail.slot === slot)),
  );
  const withPicks = (choose: (products: readonly OutfitProduct[]) => OutfitProduct) =>
    free.map(({ slot, products }) => ({ slot, product: choose(products) }));
  const merged = (items: ReturnType<typeof withPicks>): OutfitPicks => ({
    ...state.picks,
    ...Object.fromEntries(items.map(({ slot, product }) => [slot, product.id])),
  });
  for (let i = 0; i < TRIES; i++) {
    const items = withPicks((products) => products[Math.floor(random() * products.length)]!);
    const same = items.every(({ slot, product }) => state.picks[slot] === product.id);
    if (!same && (budget === null || fixed + priceOf(items) <= budget)) return merged(items);
  }
  return merged(
    withPicks((products) =>
      products.reduce((best, product) =>
        product.price.amountMinor < best.price.amountMinor ? product : best,
      ),
    ),
  );
}

export interface OutfitOffer extends MultiBuyRule {
  readonly id: string;
  readonly category: { readonly key: string } | null;
  readonly store: { readonly slug: string; readonly name: string };
}

/**
 * Aynı mağazadan gelen parçaların çoklu alım kazancı (ADR-0144); her mağazanın en çok kazandıran
 * kampanyası. Kapsamı parçanın kategorisinden dar olan kampanya sayılmaz; kesin hesap sepettedir.
 */
export function outfitSavings<O extends OutfitOffer>(
  offers: readonly O[],
  style: OutfitStyle,
  items: ReturnType<typeof outfitProducts>,
): readonly { readonly offer: O; readonly saved: number }[] {
  const best = new Map<string, { readonly offer: O; readonly saved: number }>();
  for (const offer of offers) {
    const key = offer.category?.key;
    const covered = items.filter(
      ({ slot, product }) =>
        product.store?.slug === offer.store.slug &&
        (!key || OUTFITS[style][slot] === key || OUTFITS[style][slot].startsWith(`${key}.`)),
    );
    const { saved } = bundleOf(
      offer,
      covered.map(({ product }) => product.price.amountMinor),
    );
    if (saved > (best.get(offer.store.slug)?.saved ?? 0)) {
      best.set(offer.store.slug, { offer, saved });
    }
  }
  return [...best.values()];
}
