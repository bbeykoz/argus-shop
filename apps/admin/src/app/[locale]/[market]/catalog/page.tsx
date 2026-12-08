import type { Locale } from '@argus/types';
import { Alert, Card } from '@argus/ui';
import { getLocale, getTranslations } from 'next-intl/server';
import { CategoryForm } from '../../../../components/catalog/category-form';
import { CategoryTree } from '../../../../components/catalog/category-tree';
import { NoAccess } from '../../../../components/shell';
import { buildTree, flattenTree } from '../../../../lib/catalog';
import { marketSegment } from '../../../../lib/staff';
import { loadCategories } from '../../../../server/catalog';
import { staffAccess } from '../../../../server/guard';

/** Kategori ağacı ve yeni kategori formu (CATALOG_ADMIN). */
export default async function CatalogPage({
  params,
  searchParams,
}: PageProps<'/[locale]/[market]/catalog'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, 'CATALOG_ADMIN');
  if (!access.ok) return <NoAccess />;
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations('admin.catalog');
  const result = await loadCategories(access.market);
  if (!result.ok) return <Alert tone="danger">{result.error.message}</Alert>;

  const tree = buildTree(result.data, locale);
  const parent = (await searchParams).parent;
  const basePath = `/${marketSegment(access.market)}/catalog`;
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">{t('title')}</h1>
        <p className="text-muted-foreground">{t('body')}</p>
      </div>
      <Card className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t('tree')}</h2>
        <CategoryTree nodes={tree} locale={locale} basePath={basePath} />
      </Card>
      <Card className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t('newCategory')}</h2>
        <CategoryForm
          market={segment}
          parents={flattenTree(tree, locale)}
          defaultParentId={typeof parent === 'string' ? parent : undefined}
        />
      </Card>
    </div>
  );
}
