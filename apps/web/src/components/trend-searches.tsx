import { cn } from '@argus/ui';
import { Link } from '../i18n/navigation';
import { Glyph } from './world/glyph';

/** Trend aramalar (ADR-0146): sıra numaralı çipler; ilk üçü renkli. */
export function TrendSearches({
  title,
  items,
  onPick,
  className,
}: {
  readonly title: string;
  readonly items: readonly string[];
  readonly onPick?: () => void;
  readonly className?: string;
}) {
  if (items.length === 0) return null;
  return (
    <section aria-label={title} className={className} data-testid="trend-searches">
      <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <Glyph name="bolt" className="size-3.5 text-accent" />
        {title}
      </h3>
      <ol className="flex flex-wrap gap-2 pt-2">
        {items.map((q, index) => (
          <li key={q} className="max-w-full">
            <Link
              href={{ pathname: '/search', query: { q } }}
              prefetch={false}
              {...(onPick ? { onClick: onPick } : {})}
              className="flex items-center gap-2 rounded-full border border-border bg-card-solid py-1 pl-1 pr-3 text-sm hover:border-primary"
            >
              <span
                aria-hidden
                className={cn(
                  'grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold tabular-nums',
                  index < 3 ? 'bg-accent-muted text-accent' : 'bg-muted text-muted-foreground',
                )}
              >
                {index + 1}
              </span>
              <span className="truncate">{q}</span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
