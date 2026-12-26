import type { Locale } from '@argus/types';
import { Alert, Card } from '@argus/ui';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { ArchiveForm } from '../../../../../../../components/catalog/archive-form';
import { AttributeForm } from '../../../../../../../components/catalog/attribute-form';
import {
  AddOptionForm,
  ImportOptionsForm,
  OptionList,
} from '../../../../../../../components/catalog/option-panel';
import { NoAccess } from '../../../../../../../components/shell';
import { Link } from '../../../../../../../i18n/navigation';
import { hasOptions, isUuid, nameIn } from '../../../../../../../lib/catalog';
import { marketSegment } from '../../../../../../../lib/staff';
import { archiveAttributeAction } from '../../../../../../../server/actions/catalog';
import { loadAttributes, loadOptions } from '../../../../../../../server/catalog';
import { staffAccess } from '../../../../../../../server/guard';

/** Alan: bilgiler, seçenekler (ekleme, düzenleme, CSV), arşivleme. */
export default async function AttributePage({
  params,
  searchParams,
}: PageProps<'/[locale]/[market]/catalog/[id]/attributes/[attributeId]'>) {
  const { market: segment, id, attributeId } = await params;
  const access = await staffAccess(segment, 'CATALOG_ADMIN');
  if (!access.ok) return <NoAccess />;
  if (!isUuid(id) || !isUuid(attributeId)) notFound();
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations('admin');

  const attributes = await loadAttributes(access.market, id);
  if (!attributes.ok) return <Alert tone="danger">{attributes.error.message}</Alert>;
  const attribute = attributes.data.find((a) => a.id === attributeId);
  if (!attribute) notFound();

  const parentFilter = (await searchParams).parent;
  const parent = typeof parentFilter === 'string' && parentFilter ? parentFilter : undefined;
  const options = hasOptions(attribute.type)
    ? await loadOptions(access.market, attribute.id, parent)
    : null;
  const dependsOnChoices = attributes.data
    .filter((a) => a.type === 'SELECT' && a.key !== attribute.key)
    .map((a) => ({ key: a.key, label: nameIn(a.names, locale, a.key) }));
  const categoryPath = `/${marketSegment(access.market)}/catalog/${id}`;

  return (
    <div className="flex flex-col gap-6">
      <nav className="text-sm text-muted-foreground">
        <Link href={categoryPath} className="hover:underline">
          {t('attributes.back')}
        </Link>
      </nav>
      <h1 className="text-2xl font-bold" data-testid="attribute-title">
        {nameIn(attribute.names, locale, attribute.key)}
      </h1>

      <Card className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t('attributes.details')}</h2>
        <AttributeForm
          market={segment}
          categoryId={attribute.categoryId}
          attribute={attribute}
          dependsOnChoices={dependsOnChoices}
        />
      </Card>

      {options ? (
        <Card className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">{t('options.title')}</h2>
          {attribute.dependsOn ? (
            <form className="flex flex-wrap items-end gap-2" method="get">
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                {t('options.filter')}
                <input
                  name="parent"
                  defaultValue={parent ?? ''}
                  className="h-10 rounded-md border border-input bg-card px-3"
                />
              </label>
              <button type="submit" className="h-10 rounded-md border border-input px-4 text-sm">
                {t('options.filterSubmit')}
              </button>
            </form>
          ) : null}
          {options.ok ? (
            <OptionList
              market={segment}
              options={options.data}
              locale={locale}
              withArt={attribute.key === 'game'}
            />
          ) : (
            <Alert tone="danger">{options.error.message}</Alert>
          )}
          <section className="flex flex-col gap-3 rounded-lg border border-border p-4">
            <h3 className="font-medium">{t('options.add')}</h3>
            <AddOptionForm
              market={segment}
              attributeId={attribute.id}
              dependent={attribute.dependsOn !== null}
            />
          </section>
          <details className="rounded-lg border border-border p-4">
            <summary className="cursor-pointer font-medium">{t('options.import.title')}</summary>
            <div className="mt-4">
              <ImportOptionsForm market={segment} attributeId={attribute.id} />
            </div>
          </details>
        </Card>
      ) : null}

      {attribute.inherited ? null : (
        <ArchiveForm
          action={archiveAttributeAction.bind(null, segment, id, attribute.id)}
          label={t('attributes.archive')}
          confirm={t('attributes.archiveConfirm')}
          submit={t('attributes.archiveSubmit')}
          testId="attribute-archive"
        />
      )}
    </div>
  );
}
