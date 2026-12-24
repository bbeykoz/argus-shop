/** Satır: ad ve değer; `testId` öne çıkan satırlar için (ilan no, tarih). */
export interface InfoRow {
  readonly key: string;
  readonly name: string;
  readonly value: string;
  readonly strong?: boolean;
}

/**
 * "İlan Bilgileri" (giydirme b2, sahibinden deseni): ad solda, değer sağda; satırlar ince
 * çizgiyle ayrılır, geniş ekranda iki sütuna akar.
 */
export function InfoTable({
  title,
  rows,
}: {
  readonly title: string;
  readonly rows: readonly InfoRow[];
}) {
  return (
    <section aria-labelledby="detail-info" className="flex flex-col gap-2">
      <h2
        id="detail-info"
        className="text-sm font-semibold uppercase tracking-wide text-muted-foreground"
      >
        {title}
      </h2>
      <dl className="grid gap-x-6 text-sm sm:grid-cols-2 xl:grid-cols-1" data-testid="info-table">
        {rows.map((row) => (
          <div
            key={row.key}
            className="flex justify-between gap-3 border-b border-border py-1.5"
            data-info={row.key}
          >
            <dt className="text-muted-foreground">{row.name}</dt>
            <dd
              className={
                row.strong
                  ? 'text-right font-semibold text-info-foreground'
                  : 'text-right font-medium'
              }
            >
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
