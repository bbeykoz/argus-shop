export interface Range {
  readonly min?: number;
  readonly max?: number;
}
export interface Bucket {
  readonly from: number;
  readonly to: number;
}

/** Tutamaçların kenar sırası; boş uç en dıştadır. */
export function thumbs(edges: readonly number[], range: Range): readonly [number, number] {
  const last = edges.length - 1;
  const nearest = (value: number) =>
    edges.reduce(
      (best, edge, i) => (Math.abs(edge - value) < Math.abs(edges[best]! - value) ? i : best),
      0,
    );
  return [
    range.min === undefined ? 0 : nearest(range.min),
    range.max === undefined ? last : nearest(range.max),
  ];
}

/** Tutamaç taşınınca yeni aralık. En dıştaki uç "sınırsız" demektir; uçlar birbirini geçmez. */
export function valueAt(
  edges: readonly number[],
  side: 'min' | 'max',
  index: number,
  range: Range,
): Range {
  const last = edges.length - 1;
  const value = edges[index]!;
  const outer = side === 'min' ? index === 0 : index === last;
  const other = side === 'min' ? range.max : range.min;
  if (outer) {
    if (other === undefined) return {};
    return side === 'min' ? { max: other } : { min: other };
  }
  const crossed = other !== undefined && (side === 'min' ? value > other : value < other);
  const kept = crossed ? value : other;
  const [min, max] = side === 'min' ? [value, kept] : [kept, value];
  return { ...(min === undefined ? {} : { min }), ...(max === undefined ? {} : { max }) };
}

/** Çubuk seçili aralığın içinde mi (kesişme yeter; üst kenar çubuğa dahil değildir)? */
export function inRange(bucket: Bucket, { min, max }: Range): boolean {
  return (min === undefined || bucket.to > min) && (max === undefined || bucket.from <= max);
}
