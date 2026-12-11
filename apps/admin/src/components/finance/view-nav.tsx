import { cn } from '@argus/ui';
import { Link } from '../../i18n/navigation';

/** Liste görünümü sekmeleri ve sayfalama (finans listeleri, ADR-0053). */
export function ViewNav({
  label,
  items,
}: {
  readonly label: string;
  readonly items: readonly { key: string; href: string; label: string; current: boolean }[];
}) {
  return (
    <nav className="flex gap-1" aria-label={label}>
      {items.map((item) => (
        <Link
          key={item.key}
          href={item.href}
          aria-current={item.current ? 'page' : undefined}
          className={cn(
            'rounded-md px-3 py-1.5 text-sm font-medium',
            item.current ? 'bg-primary text-primary-foreground' : 'hover:bg-muted',
          )}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

export function Pager({
  label,
  previous,
  next,
}: {
  readonly label: string;
  readonly previous: { href: string; label: string } | null;
  readonly next: { href: string; label: string } | null;
}) {
  if (!previous && !next) return null;
  return (
    <nav className="flex gap-4 text-sm font-medium" aria-label={label}>
      {previous ? (
        <Link href={previous.href} className="text-primary hover:underline">
          {previous.label}
        </Link>
      ) : null}
      {next ? (
        <Link href={next.href} className="text-primary hover:underline">
          {next.label}
        </Link>
      ) : null}
    </nav>
  );
}
