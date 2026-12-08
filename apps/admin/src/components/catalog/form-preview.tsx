import type { Locale } from '@argus/types';
import { Field, Input, Select } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { nameIn, type AdminAttribute } from '../../lib/catalog';

/**
 * İlan formunun bu kategorideki önizlemesi: web sihirbazı alanları aynı sırayla ve aynı
 * kurallarla (zorunlu/isteğe bağlı, birim, açıklama) çizer (ADR-0011). Denetimler kapalıdır.
 */
export async function FormPreview({
  attributes,
  locale,
}: {
  readonly attributes: readonly AdminAttribute[];
  readonly locale: Locale;
}) {
  const t = await getTranslations('admin.preview');
  const ordered = attributes.toSorted((a, b) => a.sortOrder - b.sortOrder);
  if (ordered.length === 0) return <p className="text-sm text-muted-foreground">{t('empty')}</p>;
  return (
    <div className="grid gap-4 sm:grid-cols-2" data-testid="form-preview">
      {ordered.map((attribute) => {
        const id = `preview-${attribute.key}`;
        const name = nameIn(attribute.names, locale, attribute.key);
        const unit = attribute.units[locale];
        const hint = attribute.hints[locale] ?? (unit ? t('unit', { unit }) : undefined);
        const label = attribute.required ? name : t('optional', { name });
        return (
          <Field key={attribute.id} id={id} label={label} hint={hint}>
            {attribute.type === 'SELECT' ||
            attribute.type === 'MULTISELECT' ||
            attribute.type === 'BOOLEAN' ? (
              <Select id={id} disabled>
                <option>
                  {attribute.type === 'BOOLEAN'
                    ? t('yesNo')
                    : t('choices', { count: attribute.optionCount })}
                </option>
              </Select>
            ) : (
              <Input id={id} disabled type={attribute.type === 'DATE' ? 'date' : 'text'} />
            )}
          </Field>
        );
      })}
    </div>
  );
}
