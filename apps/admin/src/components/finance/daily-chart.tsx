import { barHeights, type DailyRow, type FinanceSeries } from '../../lib/finance';

/**
 * Tek seri günlük sütun grafiği (ADR-0053): ince sütunlar, taban çizgisine oturan yuvarlak uç,
 * sütunlar arası 2px boşluk. Renk tek anlam taşır (seri başlıkta adlandırılır); her sütunun
 * değeri üzerine gelince ve altta tablo görünümünde okunur.
 */
export function DailyChart({
  title,
  rows,
  series,
  label,
  day,
  emptyLabel,
}: {
  readonly title: string;
  readonly rows: readonly DailyRow[];
  readonly series: FinanceSeries;
  /** Sütun açıklaması: gün ve biçimli tutar. */
  readonly label: (row: DailyRow) => string;
  readonly day: (row: DailyRow) => string;
  readonly emptyLabel: string;
}) {
  const heights = barHeights(rows.map((row) => row[series]));
  const empty = heights.every((h) => h === 0);
  const first = rows[0];
  const last = rows.at(-1);
  return (
    <figure className="flex flex-col gap-2" data-testid={`chart-${series}`}>
      <figcaption className="text-sm font-semibold">{title}</figcaption>
      {empty ? (
        <p className="text-sm text-muted-foreground">{emptyLabel}</p>
      ) : (
        <div
          className="flex h-32 items-end gap-0.5 border-b border-border"
          role="img"
          aria-label={title}
        >
          {rows.map((row, index) => (
            <div
              key={row.day}
              className="group relative flex h-full flex-1 items-end"
              title={label(row)}
            >
              <div
                className="w-full rounded-t-[4px] bg-primary/80 group-hover:bg-primary"
                style={{ height: `${heights[index]}%` }}
              />
            </div>
          ))}
        </div>
      )}
      {first && last && !empty ? (
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>{day(first)}</span>
          <span>{day(last)}</span>
        </div>
      ) : null}
    </figure>
  );
}
