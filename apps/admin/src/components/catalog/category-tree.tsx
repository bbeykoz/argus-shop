import type { Locale } from '@argus/types';
import { Badge } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { Link } from '../../i18n/navigation';
import { nameIn, type CategoryNode } from '../../lib/catalog';

interface TreeProps {
  readonly nodes: readonly CategoryNode[];
  readonly locale: Locale;
  readonly basePath: string;
}

/** İç içe kategori listesi: ad, anahtar, ilan tipi, alan sayısı ve görünürlük. */
export async function CategoryTree({ nodes, locale, basePath }: TreeProps) {
  const t = await getTranslations('admin.catalog');
  if (nodes.length === 0) return <p className="text-sm text-muted-foreground">{t('empty')}</p>;
  return (
    <ul className="flex flex-col gap-1" data-testid="category-tree">
      {nodes.map((node) => (
        <TreeItem key={node.id} node={node} locale={locale} basePath={basePath} />
      ))}
    </ul>
  );
}

async function TreeItem({
  node,
  locale,
  basePath,
}: {
  readonly node: CategoryNode;
  readonly locale: Locale;
  readonly basePath: string;
}) {
  const t = await getTranslations('admin.catalog');
  return (
    <li>
      <div className="flex flex-wrap items-center gap-2 rounded-md px-2 py-1 hover:bg-muted">
        <Link href={`${basePath}/${node.id}`} className="font-medium text-primary hover:underline">
          {nameIn(node.names, locale, node.key)}
        </Link>
        <code className="text-xs text-muted-foreground">{node.key}</code>
        {node.depth === 0 ? <Badge>{t(`listingTypes.${node.listingType}`)}</Badge> : null}
        <span className="text-xs text-muted-foreground">
          {t('attributeCount', { count: node.attributeCount })}
        </span>
        {node.enabled ? null : <Badge tone="accent">{t('disabled')}</Badge>}
      </div>
      {node.children.length > 0 ? (
        <ul className="ml-4 flex flex-col gap-1 border-l border-border pl-3">
          {node.children.map((child) => (
            <TreeItem key={child.id} node={child} locale={locale} basePath={basePath} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}
