import { Glyph } from '../world/glyph';

const STEPS = [
  { id: 'pay', icon: 'user' },
  { id: 'hold', icon: 'shield' },
  { id: 'release', icon: 'store' },
] as const;

export type MoneyStep = (typeof STEPS)[number]['id'];

/**
 * Paranın yolu: alıcı, ödeme kuruluşu, satıcı. Bozuk para çizgide ilerler, ortada bekler, onaydan
 * sonra satıcıya geçer. Hareket istemeyen kullanıcıda para ortada durur.
 */
export function MoneyPath({
  steps,
}: {
  readonly steps: Readonly<Record<MoneyStep, { readonly title: string; readonly text: string }>>;
}) {
  return (
    <div className="money-path" data-testid="money-path">
      <span aria-hidden className="money-coin">
        <Glyph name="coins" className="size-5" strokeWidth={2} />
      </span>
      <ol className="grid gap-6 md:grid-cols-3">
        {STEPS.map(({ id, icon }, i) => (
          <li key={id} className="flex gap-4 md:flex-col md:items-center md:text-center">
            <span aria-hidden className="money-stop">
              <Glyph name={icon} className="size-7" />
            </span>
            <span className="flex flex-col gap-1">
              <span className="text-lg font-bold">
                {i + 1}. {steps[id].title}
              </span>
              <span className="text-muted-foreground">{steps[id].text}</span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
