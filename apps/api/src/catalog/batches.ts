/** Tek sorgudaki satır sayısı (PostgreSQL'in parametre sınırı 65.535). */
const BATCH = 2_000;

/** Listeyi sorgu başına en çok 2.000 satırlık parçalara böler. */
export function* batches<T>(rows: readonly T[]): Generator<T[]> {
  for (let i = 0; i < rows.length; i += BATCH) yield rows.slice(i, i + BATCH);
}
