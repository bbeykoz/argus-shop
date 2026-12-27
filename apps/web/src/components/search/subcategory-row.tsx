import { categoryLook } from '@argus/config';
import { formatCount } from '@argus/i18n';
import type { Locale } from '@argus/types';
import { CategoryIcon } from '../world/category-icon';

export interface Subcategory {
  readonly id: string;
  readonly key: string;
  readonly name: string;
  readonly href: string;
  readonly count: number;
}

/**
 * Kategori sayfasının başındaki alt kategoriler (görsel 1): renkli simge, ad ve ilan sayısı. Yana
 * kayar; telefonda süzgeçler kapalıyken alt kategoriye buradan geçilir.
 */
export function SubcategoryRow({
  items,
  label,
  locale,
}: {
  readonly items: readonly Subcategory[];
  readonly label: string;
  readonly locale: Locale;
}) {
  if (items.length === 0) return null;
  return (
    <nav aria-label={label} data-testid="subcategories">
      <ul className="-mx-4 flex gap-2.5 overflow-x-auto px-4 pb-2 pt-1 [scrollbar-width:thin]">
        {items.map((item) => (
          <li key={item.id} className="shrink-0">
            <a
              href={item.href}
              className="flex h-full items-center gap-2.5 rounded-2xl border border-border bg-card py-2 pl-2 pr-4 transition hover:border-primary hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-safe:hover:-translate-y-0.5 motion-reduce:transition-none"
            >
              <CategoryIcon {...categoryLook(item.key)} className="size-10 rounded-xl" />
              <span className="flex flex-col whitespace-nowrap">
                <span className="text-sm font-semibold">{item.name}</span>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {formatCount(item.count, locale)}
                </span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
