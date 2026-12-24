import { cn } from '@argus/ui';
import type { DisplayAttribute } from '../../lib/listing-api';

/**
 * Donanım ızgarası (giydirme b2): çoklu seçim alanının bütün seçenekleri; seçilenler tikli ve
 * belirgin, seçilmeyenler soluk ve çizili (yalnızca renge dayanmaz).
 */
export function EquipmentGrid({
  attribute,
  labels,
}: {
  readonly attribute: DisplayAttribute;
  /** Ekran okuyucu için: "var" / "yok". */
  readonly labels: { readonly has: string; readonly hasNot: string };
}) {
  const picked = new Set(Array.isArray(attribute.value) ? attribute.value : []);
  return (
    <section className="flex flex-col gap-3" aria-labelledby={`equipment-${attribute.key}`}>
      <h3 id={`equipment-${attribute.key}`} className="font-semibold">
        {attribute.name}
      </h3>
      <ul
        className="grid grid-cols-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3"
        data-testid="equipment-grid"
      >
        {(attribute.options ?? []).map((option) => {
          const on = picked.has(option.value);
          return (
            <li
              key={option.value}
              className={cn(
                'flex items-center gap-2',
                on
                  ? 'font-medium'
                  : 'text-muted-foreground/60 line-through decoration-muted-foreground/40',
              )}
              data-selected={on ? 'true' : 'false'}
            >
              <span
                aria-hidden
                className={cn(
                  'flex h-4 w-4 shrink-0 items-center justify-center rounded border',
                  on ? 'border-trust bg-trust text-trust-foreground' : 'border-border',
                )}
              >
                {on ? (
                  <svg
                    viewBox="0 0 16 16"
                    width={10}
                    height={10}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={3}
                  >
                    <path d="M3 8.5l3.2 3L13 4.5" />
                  </svg>
                ) : null}
              </span>
              <span className="sr-only">{on ? labels.has : labels.hasNot}: </span>
              {option.label}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
