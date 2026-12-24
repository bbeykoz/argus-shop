/** Fiyat geçmişi grafiği (giydirme b2): saf geometri ve değişim hesapları. */
export interface PricePoint {
  readonly at: string;
  readonly amountMinor: number;
}

/** Noktaların SVG koordinatları: zaman yatay, fiyat dikey (yüksek fiyat üstte). */
export function chartPoints(
  points: readonly PricePoint[],
  box: { readonly width: number; readonly height: number; readonly pad: number },
): { x: number; y: number }[] {
  const times = points.map((p) => Date.parse(p.at));
  const prices = points.map((p) => p.amountMinor);
  const [t0, t1] = [Math.min(...times), Math.max(...times)];
  const [p0, p1] = [Math.min(...prices), Math.max(...prices)];
  const innerW = box.width - 2 * box.pad;
  const innerH = box.height - 2 * box.pad;
  return points.map((point, i) => ({
    // Aynı anda değişen fiyatlar sıra numarasıyla yayılır.
    x:
      box.pad +
      (t1 === t0
        ? (points.length === 1 ? 0.5 : i / (points.length - 1)) * innerW
        : ((times[i]! - t0) / (t1 - t0)) * innerW),
    y: box.pad + (p1 === p0 ? innerH / 2 : ((p1 - point.amountMinor) / (p1 - p0)) * innerH),
  }));
}

/** Her adımın önceki fiyata göre değişimi (baz puan, yuvarlanmış); ilk adımda `null`. */
export function priceSteps(
  points: readonly PricePoint[],
): (PricePoint & { changeBasisPoints: number | null })[] {
  return points.map((point, i) => {
    const previous = points[i - 1];
    return {
      ...point,
      changeBasisPoints:
        previous && previous.amountMinor !== 0
          ? Math.round(((point.amountMinor - previous.amountMinor) / previous.amountMinor) * 10_000)
          : null,
    };
  });
}
