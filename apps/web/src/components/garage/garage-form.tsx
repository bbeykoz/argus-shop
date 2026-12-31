'use client';

import type { FormState } from '@argus/bff';
import type { GarageReminder } from '@argus/config';
import type { Locale, Market } from '@argus/types';
import { Alert, Button, Card, Field, fieldAria, Input } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState, useTransition, type FormEvent } from 'react';
import { useRouter } from '../../i18n/navigation';
import type { GarageItem } from '../../lib/garage';
import type { PlaceView, PublicAttribute } from '../../lib/listing-api';
import {
  attributeFormValues,
  attributePayload,
  clearDependents,
  missingAttributes,
  type FormValue,
} from '../../lib/listing-wizard';
import { deleteGarageItemAction, saveGarageItemAction } from '../../server/actions/garage';
import { PlaceFields } from '../bulk-upload/place-fields';
import { AttributeField } from '../listing/attribute-field';
import { useDependentOptions } from '../listing/use-dependent-options';

const NAME_MAX = 40;

/** Araç ya da ev ekleme ve düzenleme: kategorinin değer için gereken alanları, evin yeri, son günler. */
export function GarageForm({
  categoryId,
  item,
  attributes,
  dates,
  places,
  market,
  locale,
}: {
  readonly categoryId: string;
  readonly item: GarageItem | null;
  /** Sorulan alanlar; zorunluluk garaja göre. */
  readonly attributes: readonly PublicAttribute[];
  readonly dates: readonly GarageReminder[];
  /** Evin yeri: her düzeyin listesi ve seçili kimlikler; araçta null. */
  readonly places: {
    readonly lists: readonly (readonly PlaceView[])[];
    readonly selected: readonly string[];
  } | null;
  readonly market: Market;
  readonly locale: Locale;
}) {
  const t = useTranslations('web.garage');
  const tDetails = useTranslations('web.wizard.details');
  const tPlace = useTranslations('web.wizard.location');
  const router = useRouter();
  const [name, setName] = useState(item?.name ?? '');
  const [values, setValues] = useState<Record<string, FormValue>>(() =>
    attributeFormValues(attributes, item?.values ?? {}, locale),
  );
  const [placeId, setPlaceId] = useState<string | null>(places?.selected.at(-1) ?? null);
  const [days, setDays] = useState<Partial<Record<GarageReminder, string>>>(() =>
    Object.fromEntries((item?.dates ?? []).map((date) => [date.kind, date.dueOn ?? ''])),
  );
  const [local, setLocal] = useState<Record<string, string>>({});
  const [state, setState] = useState<FormState>({ status: 'idle' });
  const [pending, start] = useTransition();
  const dependent = useDependentOptions(categoryId, attributes, (key) => String(values[key] ?? ''));
  const errors: Record<string, string | undefined> = { ...state.fields, ...local };

  const change = (key: string, value: FormValue) => {
    setValues((current) => clearDependents(attributes, { ...current, [key]: value }, key));
    setLocal(({ [`attributes.${key}`]: _, ...rest }) => rest);
  };
  const leave = () => router.push('/account/garage');
  const run = (task: () => Promise<FormState>) =>
    start(async () => {
      const result = await task();
      setState(result);
      if (result.status !== 'error') leave();
    });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const issues: Record<string, string> = {};
    for (const key of missingAttributes(attributes, values)) {
      issues[`attributes.${key}`] = tDetails('required');
    }
    if (places && !placeId) issues.placeId = tPlace('required');
    setLocal(issues);
    if (Object.keys(issues).length > 0) return;
    run(() =>
      saveGarageItemAction(item?.id ?? null, {
        categoryId,
        name: name.trim(),
        attributes: attributePayload(attributes, values, locale),
        placeId,
        dates: Object.fromEntries(Object.entries(days).filter(([, day]) => day)),
      }),
    );
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6" data-testid="garage-form">
      <Card className="grid gap-4 sm:grid-cols-2">
        <h3 className="text-lg font-semibold sm:col-span-2">{t('form.about')}</h3>
        {attributes
          // Seçeneği olmayan isteğe bağlı alan gösterilmez (modeli listelenmeyen seri).
          .filter((attribute) => {
            const list =
              attribute.dependsOn === null || attribute.required
                ? null
                : dependent.of(attribute.key);
            return !(list?.status === 'ready' && list.options.length === 0);
          })
          .map((attribute) => (
            <AttributeField
              key={attribute.key}
              attribute={attribute}
              value={values[attribute.key]}
              options={
                attribute.dependsOn === null
                  ? attribute.options
                  : dependent.of(attribute.key).options
              }
              loading={dependent.of(attribute.key).status}
              onRetry={() => dependent.retry(attribute.key)}
              error={errors[`attributes.${attribute.key}`]}
              onChange={(value) => change(attribute.key, value)}
            />
          ))}
        {places ? (
          <div className="sm:col-span-2">
            <PlaceFields
              market={market}
              regions={places.lists[0] ?? []}
              initial={places}
              idPrefix="garage-place"
              error={errors.placeId}
              onChange={(id) => {
                setPlaceId(id);
                setLocal(({ placeId: _, ...rest }) => rest);
              }}
            />
          </div>
        ) : null}
        <Field
          id="garage-name"
          label={t('form.name')}
          hint={t('form.nameHint')}
          error={errors.name}
          className="sm:col-span-2"
        >
          <Input
            {...fieldAria('garage-name', errors.name, true)}
            value={name}
            maxLength={NAME_MAX}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
      </Card>
      <Card className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1 sm:col-span-2">
          <h3 className="text-lg font-semibold">{t('form.dates')}</h3>
          <p className="text-sm text-muted-foreground">{t('form.datesHint')}</p>
        </div>
        {dates.map((kind) => {
          const id = `garage-date-${kind}`;
          const error = errors[`dates.${kind}`];
          return (
            <Field key={kind} id={id} label={t(`dates.${kind}`)} error={error}>
              <Input
                {...fieldAria(id, error)}
                type="date"
                value={days[kind] ?? ''}
                onChange={(event) =>
                  setDays((current) => ({ ...current, [kind]: event.target.value }))
                }
              />
            </Field>
          );
        })}
      </Card>
      {state.status === 'error' && state.message ? (
        <Alert tone="danger">{state.message}</Alert>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={pending} aria-busy={pending} data-testid="garage-save">
          {t(item ? 'form.save' : 'form.add')}
        </Button>
        <Button variant="outline" disabled={pending} onClick={leave}>
          {t('form.cancel')}
        </Button>
        {item ? (
          <Button
            variant="ghost"
            className="ml-auto text-danger"
            disabled={pending}
            onClick={() => {
              if (window.confirm(t('form.confirmDelete'))) {
                run(() => deleteGarageItemAction(item.id));
              }
            }}
            data-testid="garage-delete"
          >
            {t('form.delete')}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
