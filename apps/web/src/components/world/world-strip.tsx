import { categoryLook } from '@argus/config';
import { Link } from '../../i18n/navigation';
import type { CategoryNode } from '../../lib/listing-api';
import { CategoryIcon } from './category-icon';
import { STRIP_ITEM, STRIP_LIST, STRIP_NAV } from './strip';

/** Başlığın altındaki kategori şeridi: renkli simgeler ve altlarında kategori adları. */
export function WorldStrip({
  roots,
  label,
}: {
  readonly roots: readonly CategoryNode[];
  readonly label: string;
}) {
  if (roots.length === 0) return null;
  return (
    <nav aria-label={label} className={STRIP_NAV} data-testid="world-strip">
      <ul className={STRIP_LIST}>
        {roots.map((root) => {
          const look = categoryLook(root.key, root.icon);
          return (
            <li key={root.id} className="flex min-w-21 max-w-32 flex-1 shrink-0">
              <Link
                href={{ pathname: '/[...path]', params: { path: [root.slug] } }}
                className={STRIP_ITEM}
              >
                <CategoryIcon icon={look.icon} tint={look.tint} />
                <span className="hyphens-auto text-balance break-words">{root.name}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
