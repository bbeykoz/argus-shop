/** Uzun listeyi parçalar halinde sırayla işler. */
export async function inChunks<T>(
  rows: readonly T[],
  size: number,
  run: (chunk: T[]) => Promise<unknown>,
): Promise<void> {
  for (let i = 0; i < rows.length; i += size) await run(rows.slice(i, i + size));
}
