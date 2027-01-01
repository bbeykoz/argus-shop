import { multiBuyShareBps, QuoteError, splitMultiBuy, type MultiBuyRule } from '@argus/config';

/** Yürürlükteki kampanya: kural, mağazası ve kapsamı. */
export interface RunningMultiBuy extends MultiBuyRule {
  readonly id: string;
  readonly storeUserId: string;
  /** Yalnızca bu kategori ve altı; boşsa mağazanın bütün ürünleri. */
  readonly categoryKey: string | null;
}

/** Kampanyanın bakacağı satır. `priced`: indirimli tutarlar; teklif, kapora ve kapıda ödemede yok. */
export interface MultiBuyTarget<T> {
  readonly sellerId: string;
  /** Kökten yaprağa kategori anahtarları. */
  readonly categoryKeys: readonly string[];
  readonly unitMinor: number;
  readonly quantity: number;
  readonly priced: ((multiBuyMinor: number) => T) | null;
}

/** Kampanyanın sepetteki durumu: verdiği indirim ve (bir sonraki) indirime kalan ürün. */
export interface MultiBuyProgress {
  readonly id: string;
  readonly discountMinor: number;
  readonly units: number;
  readonly missing: number;
}

const covers = (rule: RunningMultiBuy, target: MultiBuyTarget<unknown>) =>
  target.priced !== null &&
  target.sellerId === rule.storeUserId &&
  (rule.categoryKey === null || target.categoryKeys.includes(rule.categoryKey));

/** Dar kapsamlı kampanya önce, sonra çok indirim veren. */
const byPriority = (a: RunningMultiBuy, b: RunningMultiBuy) =>
  Number(a.categoryKey === null) - Number(b.categoryKey === null) ||
  multiBuyShareBps(b) - multiBuyShareBps(a) ||
  a.minQuantity - b.minQuantity ||
  (a.id < b.id ? -1 : 1);

/**
 * Kampanyaları satırlara uygular (ADR-0144). Bir satır en çok bir kampanyadan indirim alır;
 * indirimden sonraki tutar en az komisyonu karşılamıyorsa o kampanya hiç uygulanmaz.
 */
export function applyMultiBuys<T>(
  rules: readonly RunningMultiBuy[],
  targets: readonly MultiBuyTarget<T>[],
): {
  readonly lines: readonly ({ readonly id: string; readonly priced: T } | null)[];
  readonly progress: readonly MultiBuyProgress[];
} {
  const lines: ({ id: string; priced: T } | null)[] = targets.map(() => null);
  const progress = rules.toSorted(byPriority).map((rule): MultiBuyProgress => {
    const open = targets.flatMap((target, index) =>
      lines[index] === null && covers(rule, target) ? [{ target, index }] : [],
    );
    const result = splitMultiBuy(
      rule,
      open.map(({ target }) => target),
    );
    const rest = { id: rule.id, units: result.units, missing: result.missing };
    try {
      const priced = open.flatMap(({ target, index }, i) => {
        const cut = result.lines[i]!;
        return cut > 0 ? [{ index, line: { id: rule.id, priced: target.priced!(cut) } }] : [];
      });
      for (const { index, line } of priced) lines[index] = line;
      return { ...rest, discountMinor: result.totalMinor };
    } catch (error) {
      if (!(error instanceof QuoteError)) throw error;
      return { ...rest, discountMinor: 0 };
    }
  });
  return { lines, progress };
}
