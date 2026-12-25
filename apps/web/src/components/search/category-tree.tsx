import { formatNumber } from '@argus/i18n';
import type { Locale } from '@argus/types';
import { Card, cn } from '@argus/ui';
import { getTranslations } from 'next-intl/server';

/** Dalların ilk bu kadarı açık; kalanı "N seçenek daha" altında. */
const VISIBLE = 10;

export interface TreeNode {
  readonly id: string;
  readonly name: string;
  readonly href: string;
}

/**
 * Sol ağaç (giydirme b3, sahibinden düzeni): Vasıta › Otomobil › BMW › 3 Serisi, altında sıradaki
 * adımın sayılı seçenekleri. Üst basamağa basınca oraya dönülür.
 */
export async function CategoryTree({
  trail,
  branches,
  locale,
}: {
  /** Kökten bulunulan yere; sonuncusu bu sayfa. */
  readonly trail: readonly TreeNode[];
  readonly branches: readonly (TreeNode & { readonly count: number })[];
  readonly locale: Locale;
}) {
  const t = await getTranslations('web.search.tree');
  const indent = (depth: number) => ({ paddingInlineStart: `${depth * 0.75}rem` });
  const item = (node: (typeof branches)[number]) => (
    <li key={node.id}>
      <a
        href={node.href}
        style={indent(trail.length)}
        className="flex justify-between gap-2 rounded-md py-1 pr-2 text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="truncate">{node.name}</span>
        <span className="text-xs tabular-nums text-muted-foreground">
          {formatNumber(node.count, locale)}
        </span>
      </a>
    </li>
  );
  const rest = branches.slice(VISIBLE);
  return (
    <Card className="p-3">
      <nav aria-label={t('label')} data-testid="category-tree">
        <ol>
          {trail.map((node, depth) => {
            const here = depth === trail.length - 1;
            return (
              <li key={node.id} style={indent(depth)}>
                <a
                  href={node.href}
                  aria-current={here ? 'page' : undefined}
                  className={cn(
                    'block rounded-md py-1 text-sm hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    here ? 'font-bold text-accent' : 'font-medium',
                  )}
                >
                  {node.name}
                </a>
              </li>
            );
          })}
        </ol>
        {branches.length > 0 ? (
          <ul data-testid="search-categories">
            {branches.slice(0, VISIBLE).map(item)}
            {rest.length > 0 ? (
              <li>
                <details>
                  <summary
                    style={indent(trail.length)}
                    className="cursor-pointer py-1 text-sm font-semibold text-accent"
                  >
                    {t('more', { count: rest.length })}
                  </summary>
                  <ul className="max-h-80 overflow-y-auto">{rest.map(item)}</ul>
                </details>
              </li>
            ) : null}
          </ul>
        ) : null}
      </nav>
    </Card>
  );
}
