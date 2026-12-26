import type { Locale } from '@argus/types';
import { Alert, Card } from '@argus/ui';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { ArchiveForm } from '../../../../../components/catalog/archive-form';
import { AttributeForm } from '../../../../../components/catalog/attribute-form';
import { AttributeTable } from '../../../../../components/catalog/attribute-table';
import { CategoryForm } from '../../../../../components/catalog/category-form';
import { FormPreview } from '../../../../../components/catalog/form-preview';
import { ImageForm } from '../../../../../components/catalog/image-form';
import { SyncForm } from '../../../../../components/catalog/sync-form';
import { NoAccess } from '../../../../../components/shell';
import { Link } from '../../../../../i18n/navigation';
import {
  ancestors,
  buildTree,
  flattenTree,
  isUuid,
  nameIn,
  subtreeIds,
} from '../../../../../lib/catalog';
import { marketSegment } from '../../../../../lib/staff';
import { archiveCategoryAction } from '../../../../../server/actions/catalog';
import { loadAttributes, loadCategories } from '../../../../../server/catalog';
import { staffAccess } from '../../../../../server/guard';

/** Kategori: bilgiler, alanlar, form önizlemesi, diğer markete kopyalama, arşivleme. */
export default async function CategoryPage({
  params,
}: PageProps<'/[locale]/[market]/catalog/[id]'>) {
  const { market: segment, id } = await params;
  const access = await staffAccess(segment, 'CATALOG_ADMIN');
  if (!access.ok) return <NoAccess />;
  if (!isUuid(id)) notFound();
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations('admin');

  const [categories, attributes] = await Promise.all([
    loadCategories(access.market),
    loadAttributes(access.market, id),
  ]);
  if (!categories.ok) return <Alert tone="danger">{categories.error.message}</Alert>;
  const category = categories.data.find((c) => c.id === id);
  if (!category) notFound();
  if (!attributes.ok) return <Alert tone="danger">{attributes.error.message}</Alert>;

  const basePath = `/${marketSegment(access.market)}/catalog`;
  const excluded = subtreeIds(categories.data, id);
  const parents = flattenTree(buildTree(categories.data, locale), locale).filter(
    (choice) => !excluded.has(choice.id),
  );
  const trail = ancestors(categories.data, id);
  const dependsOnChoices = attributes.data
    .filter((a) => a.type === 'SELECT')
    .map((a) => ({ key: a.key, label: nameIn(a.names, locale, a.key) }));
  const targets = access.staff.staffMarkets.filter((m) => m !== access.market);

  return (
    <div className="flex flex-col gap-6">
      <nav aria-label={t('catalog.title')} className="text-sm text-muted-foreground">
        <Link href={basePath} className="hover:underline">
          {t('catalog.back')}
        </Link>
        {trail.slice(0, -1).map((item) => (
          <span key={item.id}>
            {' / '}
            <Link href={`${basePath}/${item.id}`} className="hover:underline">
              {nameIn(item.names, locale, item.key)}
            </Link>
          </span>
        ))}
      </nav>
      <h1 className="text-2xl font-bold" data-testid="category-title">
        {nameIn(category.names, locale, category.key)}
      </h1>

      <Card className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t('catalog.details')}</h2>
        <CategoryForm market={segment} category={category} parents={parents} />
        {category.listingType === 'DIGITAL' ? (
          <div className="border-t border-border pt-4">
            <ImageForm market={segment} kind="categories" id={id} imageUrl={category.imageUrl} />
          </div>
        ) : null}
      </Card>

      <Card className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t('attributes.title')}</h2>
        <p className="text-sm text-muted-foreground">{t('attributes.body')}</p>
        <AttributeTable attributes={attributes.data} locale={locale} basePath={basePath} />
        <details className="rounded-lg border border-border p-4" data-testid="attribute-new">
          <summary className="cursor-pointer font-medium">{t('attributes.new')}</summary>
          <div className="mt-4">
            <AttributeForm market={segment} categoryId={id} dependsOnChoices={dependsOnChoices} />
          </div>
        </details>
      </Card>

      <Card className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t('preview.title')}</h2>
        <p className="text-sm text-muted-foreground">{t('preview.body')}</p>
        <FormPreview attributes={attributes.data} locale={locale} />
      </Card>

      {targets.length > 0 ? (
        <Card className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">{t('catalog.sync.title')}</h2>
          <SyncForm market={segment} categoryId={id} targets={targets} />
        </Card>
      ) : null}

      <ArchiveForm
        action={archiveCategoryAction.bind(null, segment, id)}
        label={t('catalog.archive')}
        confirm={t('catalog.archiveConfirm')}
        submit={t('catalog.archiveSubmit')}
        testId="category-archive"
      />
    </div>
  );
}
