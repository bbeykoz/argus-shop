import type { Locale } from '@argus/types';
import { Badge } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { Link } from '../../i18n/navigation';
import { hasOptions, nameIn, type AdminAttribute } from '../../lib/catalog';

/** Kategorinin geçerli alanları; üst kategoriden gelenler işaretlenir. */
export async function AttributeTable({
  attributes,
  locale,
  basePath,
}: {
  readonly attributes: readonly AdminAttribute[];
  readonly locale: Locale;
  /** `/tr/catalog` gibi; alan sayfası `${basePath}/<kategori>/attributes/<alan>`. */
  readonly basePath: string;
}) {
  const t = await getTranslations('admin.attributes');
  if (attributes.length === 0) {
    return <p className="text-sm text-muted-foreground">{t('empty')}</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm" data-testid="attribute-table">
        <thead className="text-xs text-muted-foreground uppercase">
          <tr>
            <th className="py-2 pr-4">{t('name')}</th>
            <th className="py-2 pr-4">{t('key')}</th>
            <th className="py-2 pr-4">{t('type')}</th>
            <th className="py-2 pr-4">{t('flags')}</th>
            <th className="py-2" />
          </tr>
        </thead>
        <tbody>
          {attributes.map((attribute) => (
            <tr key={attribute.id} className="border-t border-border">
              <td className="py-2 pr-4 font-medium">
                {nameIn(attribute.names, locale, attribute.key)}
              </td>
              <td className="py-2 pr-4">
                <code>{attribute.key}</code>
              </td>
              <td className="py-2 pr-4">
                {t(`types.${attribute.type}`)}
                {hasOptions(attribute.type) ? (
                  <span className="text-muted-foreground">
                    {' · '}
                    {t('optionCount', { count: attribute.optionCount })}
                  </span>
                ) : null}
              </td>
              <td className="py-2 pr-4">
                <div className="flex flex-wrap gap-1">
                  {attribute.required ? <Badge tone="accent">{t('required')}</Badge> : null}
                  {attribute.filterable ? <Badge>{t('filterable')}</Badge> : null}
                  {attribute.inherited ? <Badge>{t('inherited')}</Badge> : null}
                </div>
              </td>
              <td className="py-2 text-right">
                <Link
                  href={`${basePath}/${attribute.categoryId}/attributes/${attribute.id}`}
                  className="font-medium text-primary hover:underline"
                >
                  {t('edit')}
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
