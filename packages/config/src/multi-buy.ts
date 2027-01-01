/**
 * Çoklu alım indirimi hesabı (ADR-0144). İndirimi satıcı karşılar: komisyon indirimli fiyattan
 * alınır. Sepet, ürün sayfası ve örnek hesap aynı işlevi kullanır.
 */
export const MULTI_BUY_KINDS = ['BUY_PAY', 'QUANTITY'] as const;
export type MultiBuyKind = (typeof MULTI_BUY_KINDS)[number];

export interface MultiBuyRule {
  readonly kind: MultiBuyKind;
  /** `BUY_PAY`: kaç al; `QUANTITY`: en az kaç ürün. */
  readonly minQuantity: number;
  /** `BUY_PAY`: kaç öde. */
  readonly payQuantity: number | null;
  /** `QUANTITY`: oran (baz puan). */
  readonly percentBps: number | null;
}

export interface MultiBuyLine {
  readonly unitMinor: number;
  readonly quantity: number;
}

export interface MultiBuyResult {
  readonly totalMinor: number;
  /** Satır başına indirim, verilen sırada. */
  readonly lines: readonly number[];
  /** Kampanyaya giren ürün adedi. */
  readonly units: number;
  /** (Bir sonraki) indirim için eklenecek ürün adedi; gerekmiyorsa 0. */
  readonly missing: number;
}

/** İndirimin fiyata en yüksek payı (baz puan): "3 al 2 öde" üçte bir, yani 3.334. */
export const multiBuyShareBps = (rule: MultiBuyRule): number =>
  rule.kind === 'QUANTITY'
    ? (rule.percentBps ?? 0)
    : Math.ceil(((rule.minQuantity - (rule.payQuantity ?? 0)) * 10_000) / rule.minQuantity);

/** `total` tutarını ağırlıklara orantılı böler; kuruş artığı ilk sıralara gider. */
function spread(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  const shares = weights.map((weight) => Number((BigInt(total) * BigInt(weight)) / BigInt(sum)));
  let left = total - shares.reduce((a, b) => a + b, 0);
  for (let i = 0; left > 0; i = (i + 1) % shares.length) {
    if (shares[i]! >= weights[i]!) continue;
    shares[i]! += 1;
    left -= 1;
  }
  return shares;
}

/**
 * İndirimi satırlara böler. "N al M öde"de ürünler pahalıdan ucuza sıralanıp N'li gruplanır, her
 * tam grubun en ucuz N−M ürünü bedavadır. Bedava ürünün tutarı grubun bütün ürünlerine fiyatlarıyla
 * orantılı yayılır: biri iade edilirse alıcı ödediği payı geri alır, hiçbir sipariş sıfır tutarlı
 * olmaz.
 */
export function splitMultiBuy(rule: MultiBuyRule, lines: readonly MultiBuyLine[]): MultiBuyResult {
  const units = lines.reduce((total, line) => total + line.quantity, 0);
  const none = lines.map(() => 0);
  const { minQuantity } = rule;
  if (rule.kind === 'QUANTITY') {
    if (units < minQuantity) {
      return { totalMinor: 0, lines: none, units, missing: minQuantity - units };
    }
    const cuts = lines.map(({ unitMinor, quantity }) =>
      Math.floor((unitMinor * quantity * (rule.percentBps ?? 0)) / 10_000),
    );
    return { totalMinor: cuts.reduce((a, b) => a + b, 0), lines: cuts, units, missing: 0 };
  }
  const sorted = lines
    .flatMap(({ unitMinor, quantity }, index) =>
      Array.from({ length: quantity }, () => ({ index, unitMinor })),
    )
    .sort((a, b) => b.unitMinor - a.unitMinor || a.index - b.index);
  const free = minQuantity - (rule.payQuantity ?? minQuantity);
  const cuts = [...none];
  let totalMinor = 0;
  for (let start = 0; start + minQuantity <= sorted.length; start += minQuantity) {
    const group = sorted.slice(start, start + minQuantity);
    const cut = group.slice(minQuantity - free).reduce((sum, unit) => sum + unit.unitMinor, 0);
    if (cut === 0) continue;
    const shares = spread(
      cut,
      group.map((unit) => unit.unitMinor),
    );
    group.forEach((unit, i) => (cuts[unit.index]! += shares[i]!));
    totalMinor += cut;
  }
  return {
    totalMinor,
    lines: cuts,
    units,
    missing: units === 0 ? minQuantity : (minQuantity - (units % minQuantity)) % minQuantity,
  };
}
