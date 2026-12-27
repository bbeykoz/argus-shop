/** Galerinin altında öne çıkan bilgiler: değer büyük, adı küçük. */
export function KeyFacts({
  facts,
}: {
  readonly facts: readonly {
    readonly key: string;
    readonly name: string;
    readonly value: string;
  }[];
}) {
  if (facts.length === 0) return null;
  return (
    <dl className="grid grid-cols-3 gap-2" data-testid="key-facts">
      {facts.map((fact) => (
        <div
          key={fact.key}
          className="flex flex-col-reverse justify-end gap-0.5 rounded-xl border border-border bg-card px-3 py-2.5"
          data-fact={fact.key}
        >
          <dt className="text-xs text-muted-foreground">{fact.name}</dt>
          <dd className="break-words text-sm font-bold sm:text-base">{fact.value}</dd>
        </div>
      ))}
    </dl>
  );
}
