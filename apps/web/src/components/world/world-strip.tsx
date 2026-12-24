import { Link } from '../../i18n/navigation';
import type { CategoryNode } from '../../lib/listing-api';

/** Başlığın altındaki dünya menü şeridi: kök kategoriler ve ilk seviye alt kategoriler. */
export function WorldStrip({
  roots,
  label,
}: {
  readonly roots: readonly CategoryNode[];
  readonly label: string;
}) {
  if (roots.length === 0) return null;
  return (
    <nav
      aria-label={label}
      className="border-b border-border/60 bg-card/80 backdrop-blur"
      data-testid="world-strip"
    >
      <ul className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 py-2 text-sm">
        {roots.flatMap((root) => [
          <li key={root.id}>
            <Link
              href={{ pathname: '/[...path]', params: { path: [root.slug] } }}
              className="block whitespace-nowrap rounded-full px-3 py-1.5 font-semibold hover:bg-muted"
            >
              {root.name}
            </Link>
          </li>,
          ...root.children.slice(0, 6).map((child) => (
            <li key={child.id}>
              <Link
                href={{ pathname: '/[...path]', params: { path: [root.slug, child.slug] } }}
                className="block whitespace-nowrap rounded-full px-3 py-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                {child.name}
              </Link>
            </li>
          )),
        ])}
      </ul>
    </nav>
  );
}
