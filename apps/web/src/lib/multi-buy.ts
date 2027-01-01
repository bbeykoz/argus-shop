import { multiBuyShareBps, splitMultiBuy, type MultiBuyRule } from '@argus/config';
import type { useTranslations } from 'next-intl';
import type { Money } from './orders';

/** Çoklu alım kampanyaları (API `/v1/multi-buy`, `/v1/me/multi-buy`; ADR-0144). */

export interface MultiBuyView extends MultiBuyRule {
  readonly id: string;
  /** Kapsam; null ise mağazanın bütün ürünleri. */
  readonly category: {
    readonly id: string | null;
    readonly key: string;
    readonly name: string;
  } | null;
  readonly endsAt: string;
}

/** Sepetteki durumu: verdiği indirim ve (bir sonraki) indirime kalan ürün. */
export interface MultiBuyProgress extends MultiBuyView {
  readonly discount: Money;
  readonly units: number;
  readonly missing: number;
}

export type MultiBuyState = 'ACTIVE' | 'ENDED' | 'DISABLED';

export interface ManagedMultiBuy extends MultiBuyView {
  readonly state: MultiBuyState;
  readonly sold: number;
  readonly revenue: Money;
  readonly given: Money;
}

export interface MultiBuySample {
  readonly id: string;
  readonly title: string;
  readonly cover: string | null;
  readonly price: Money;
  readonly categoryKeys: readonly string[];
}

export interface MyMultiBuys {
  readonly enabled: boolean;
  readonly limits: {
    readonly maxActive: number;
    readonly maxQuantity: number;
    readonly maxShareBps: number;
    readonly maxDays: number;
  };
  /** Kampanyaya girebilen ürün sayısı ve kategorilere dağılımı (üst kategoride toplam). */
  readonly products: number;
  readonly categories: readonly {
    readonly key: string;
    readonly name: string;
    readonly products: number;
  }[];
  readonly samples: readonly MultiBuySample[];
  readonly items: readonly ManagedMultiBuy[];
}

export interface MultiBuyShelfItem extends MultiBuyView {
  readonly store: {
    readonly slug: string;
    readonly name: string;
    readonly logoUrl: string | null;
  };
  readonly products: readonly {
    readonly id: string;
    readonly slug: string;
    readonly title: string;
    readonly cover: string | null;
    readonly price: Money;
  }[];
}

/** Mağaza sayfasındaki kampanyanın bağlantı noktası. */
export const multiBuyAnchor = (id: string) => `multi-buy-${id}`;

type T = ReturnType<typeof useTranslations<'web.multiBuy'>>;

/** "3 al 2 öde" ya da "3 ve üstü %15 indirim". */
export const ruleText = (t: T, rule: MultiBuyRule): string =>
  rule.kind === 'BUY_PAY'
    ? t('rule.BUY_PAY', { buy: rule.minQuantity, pay: rule.payQuantity ?? 0 })
    : t('rule.QUANTITY', { count: rule.minQuantity, percent: (rule.percentBps ?? 0) / 100 });

/** Kazancın düz cümlesi: "En ucuz ürün bedava". */
export const gainText = (t: T, rule: MultiBuyRule): string =>
  rule.kind === 'BUY_PAY'
    ? t('gain.BUY_PAY', { free: freeCount(rule) })
    : t('gain.QUANTITY', { count: rule.minQuantity, percent: (rule.percentBps ?? 0) / 100 });

export const scopeText = (t: T, { category }: Pick<MultiBuyView, 'category'>): string =>
  category ? t('scope.category', { category: category.name }) : t('scope.all');

/** Sepette bir sonraki indirime çağrı; gerek yoksa null. */
export function nudgeText(t: T, progress: MultiBuyProgress): string | null {
  const { missing: count, discount, units } = progress;
  if (count === 0 || units === 0) return null;
  if (discount.amountMinor > 0) return t('cart.again', { count });
  return progress.kind === 'BUY_PAY'
    ? t('cart.BUY_PAY', { count, free: freeCount(progress) })
    : t('cart.QUANTITY', { count, percent: (progress.percentBps ?? 0) / 100 });
}

/** Her tam grupta bedava gelen ürün. */
export const freeCount = ({ minQuantity, payQuantity }: MultiBuyRule): number =>
  minQuantity - (payQuantity ?? minQuantity);

/** Seçilen (birer adet) ürünlerin paketi: toplam, indirim ve hangilerinin bedava geldiği. */
export function bundleOf(rule: MultiBuyRule, prices: readonly number[]) {
  const before = prices.reduce((sum, price) => sum + price, 0);
  const { totalMinor: saved, missing } = splitMultiBuy(
    rule,
    prices.map((unitMinor) => ({ unitMinor, quantity: 1 })),
  );
  const free = new Set<number>();
  if (saved > 0 && rule.kind === 'BUY_PAY') {
    const sorted = prices
      .map((price, index) => ({ price, index }))
      .sort((a, b) => b.price - a.price || a.index - b.index);
    for (let i = 0; i + rule.minQuantity <= sorted.length; i += rule.minQuantity) {
      for (const { index } of sorted.slice(i + (rule.payQuantity ?? 0), i + rule.minQuantity)) {
        free.add(index);
      }
    }
  }
  return { before, saved, after: before - saved, missing, free };
}

/** Bu adet için panelin sınırına sığan ödenecek adetler (formdaki seçenekler). */
export const payOptions = (minQuantity: number, maxShareBps: number): readonly number[] =>
  Array.from({ length: minQuantity - 1 }, (_, i) => i + 1).filter(
    (payQuantity) =>
      multiBuyShareBps({ kind: 'BUY_PAY', minQuantity, payQuantity, percentBps: null }) <=
      maxShareBps,
  );
