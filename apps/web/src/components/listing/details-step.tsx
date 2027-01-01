'use client';

import { isBodyPartKey, SKIN_EXTERIOR, SKIN_FLOAT, skinExterior, wearFits } from '@argus/config';
import { formatNumberInput } from '@argus/i18n/client';
import {
  DESCRIPTION_MAX,
  DESCRIPTION_MIN,
  LOCALES,
  TITLE_MAX,
  TITLE_MIN,
  type Locale,
} from '@argus/types';
import { Card, Field, fieldAria, Input, Select, Textarea } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState, useTransition, type FormEvent } from 'react';
import { useRouter } from '../../i18n/navigation';
import type { FormState } from '@argus/bff';
import type { CategorySchema, OwnListing } from '../../lib/listing-api';
import {
  attributeFormValues,
  attributePayload,
  clearDependents,
  missingAttributes,
  type FormValue,
} from '../../lib/listing-wizard';
import {
  createListingAction,
  updateListingAction,
  type ListingResult,
} from '../../server/actions/listings';
import { AttributeField } from './attribute-field';
import { BodyDiagramInput } from './body-diagram-input';
import { useDependentOptions } from './use-dependent-options';
import { StepFooter, useStepSave, type StepContext } from './step-nav';

/** Başlık, açıklama, ilan dili ve kategorinin alanları. Yeni ilanda taslağı bu adım açar. */
export function DetailsStep({
  schema,
  listing,
  context,
  locale,
}: {
  readonly schema: CategorySchema;
  readonly listing: OwnListing | null;
  readonly context: StepContext | null;
  readonly locale: Locale;
}) {
  const t = useTranslations('web.wizard.details');
  const tLanguage = useTranslations('common.language');
  const router = useRouter();
  const step = useStepSave(context ?? { listingId: '', steps: ['details'], step: 'details' });
  const [title, setTitle] = useState(listing?.title ?? '');
  const [description, setDescription] = useState(listing?.description ?? '');
  const [originalLocale, setOriginalLocale] = useState<Locale>(listing?.originalLocale ?? locale);
  const [values, setValues] = useState<Record<string, FormValue>>(() =>
    attributeFormValues(schema.attributes, listing?.values ?? {}, locale),
  );
  const [local, setLocal] = useState<Record<string, string>>({});
  const [creating, setCreating] = useState<FormState<ListingResult>>({ status: 'idle' });
  const [createPending, startCreate] = useTransition();

  // Bağımlı alanların seçenekleri üst alanın değerine göre yüklenir (seri ← marka, model ← seri).
  const lists = schema.attributes.filter((a) => a.type === 'SELECT');
  const dependent = useDependentOptions(schema.categoryId, lists, (key) =>
    String(values[key] ?? ''),
  );

  const state = creating.status === 'error' ? creating : step.state;
  const errors: Record<string, string | undefined> = { ...state.fields, ...local };

  const validate = () => {
    const issues: Record<string, string> = {};
    const titleLength = title.trim().length;
    if (titleLength < TITLE_MIN || titleLength > TITLE_MAX) {
      issues.title = t('titleLength', { min: TITLE_MIN, max: TITLE_MAX });
    }
    const descriptionLength = description.trim().length;
    if (descriptionLength < DESCRIPTION_MIN || descriptionLength > DESCRIPTION_MAX) {
      issues.description = t('descriptionLength', { min: DESCRIPTION_MIN, max: DESCRIPTION_MAX });
    }
    for (const key of missingAttributes(schema.attributes, values)) {
      issues[`attributes.${key}`] = t('required');
    }
    const range = skinExterior(values[SKIN_EXTERIOR]);
    const wear = attributePayload(schema.attributes, values, locale)[SKIN_FLOAT];
    if (range && wear !== undefined && !(typeof wear === 'number' && wearFits(range.value, wear))) {
      issues[`attributes.${SKIN_FLOAT}`] = t('wear', {
        code: range.code,
        from: formatNumberInput(range.min, locale),
        to: formatNumberInput(range.max, locale),
      });
    }
    setLocal(issues);
    return Object.keys(issues).length === 0;
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!validate()) return;
    const fields = {
      title,
      description,
      originalLocale,
      attributes: attributePayload(schema.attributes, values, locale),
    };
    if (context) {
      step.save(() => updateListingAction(context.listingId, fields));
      return;
    }
    startCreate(async () => {
      const result = await createListingAction({ ...fields, categoryId: schema.categoryId });
      setCreating(result);
      const id = result.data?.id;
      if (result.status !== 'error' && id) {
        router.replace({
          pathname: '/post-listing/[id]',
          params: { id },
          query: { step: 'photos' },
        });
      }
    });
  };

  const change = (key: string, value: FormValue) => {
    setValues((current) => clearDependents(schema.attributes, { ...current, [key]: value }, key));
    setLocal(({ [`attributes.${key}`]: _, ...rest }) => rest);
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
      <Card className="flex flex-col gap-4">
        <Field
          id="title"
          label={t('titleLabel')}
          hint={t('titleHint', { count: title.trim().length, max: TITLE_MAX })}
          error={errors.title}
        >
          <Input
            {...fieldAria('title', errors.title)}
            value={title}
            maxLength={TITLE_MAX}
            onChange={(event) => setTitle(event.target.value)}
          />
        </Field>
        <Field
          id="description"
          label={t('descriptionLabel')}
          hint={t('descriptionHint', { count: description.trim().length, max: DESCRIPTION_MAX })}
          error={errors.description}
        >
          <Textarea
            {...fieldAria('description', errors.description)}
            rows={8}
            value={description}
            maxLength={DESCRIPTION_MAX}
            onChange={(event) => setDescription(event.target.value)}
          />
        </Field>
        <Field id="originalLocale" label={t('languageLabel')} hint={t('languageHint')}>
          <Select
            id="originalLocale"
            value={originalLocale}
            onChange={(event) => setOriginalLocale(event.target.value as Locale)}
          >
            {LOCALES.map((value) => (
              <option key={value} value={value}>
                {tLanguage(value)}
              </option>
            ))}
          </Select>
        </Field>
      </Card>
      {schema.attributes.length > 0 ? (
        <Card className="grid gap-4 sm:grid-cols-2">
          <h2 className="text-lg font-semibold sm:col-span-2">{t('attributesTitle')}</h2>
          {schema.attributes
            .filter((a) => !isBodyPartKey(a.key))
            // Seçeneği olmayan isteğe bağlı alan gösterilmez (modeli listelenmeyen seri).
            .filter((a) => {
              // Seçimli olmayan bağımlı alan (aşınma değeri) üst seçimden sonra sorulur.
              if (a.dependsOn !== null && a.type !== 'SELECT') return Boolean(values[a.dependsOn]);
              const list = a.dependsOn === null || a.required ? null : dependent.of(a.key);
              return !(list?.status === 'ready' && list.options.length === 0);
            })
            .map((attribute) => (
              <div
                key={attribute.key}
                className={attribute.type === 'MULTISELECT' ? 'sm:col-span-2' : undefined}
              >
                <AttributeField
                  attribute={attribute}
                  value={values[attribute.key]}
                  options={
                    attribute.dependsOn === null || attribute.type !== 'SELECT'
                      ? attribute.options
                      : dependent.of(attribute.key).options
                  }
                  loading={dependent.of(attribute.key).status}
                  onRetry={() => dependent.retry(attribute.key)}
                  error={errors[`attributes.${attribute.key}`]}
                  onChange={(value) => change(attribute.key, value)}
                />
              </div>
            ))}
          {/* Boya/değişen parçaları tek tek seçim yerine araç şemasında (giydirme b2). */}
          {schema.attributes.some((a) => isBodyPartKey(a.key)) ? (
            <div className="sm:col-span-2">
              <BodyDiagramInput values={values} onChange={change} />
            </div>
          ) : null}
        </Card>
      ) : null}
      <StepFooter context={context} pending={step.pending || createPending} state={state} />
    </form>
  );
}
