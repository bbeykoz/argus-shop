'use client';

import { IDLE, type FormState } from '@argus/bff';
import { parseAmountInput } from '@argus/i18n/client';
import type { Currency, Locale } from '@argus/types';
import { Field, fieldAria, Input, Select, Textarea } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';
import type { BuyRequestCategory } from '../../lib/buy-requests';
import type { PlaceView } from '../../lib/listing-api';
import { createBuyRequestAction } from '../../server/actions/buy-requests';
import { FormAlert, SubmitButton } from '../form-parts';
import { RequestNote } from './request-note';

/** Alım ilanı formu: yazdıkça satıcının göreceği kâğıt yanında çizilir. */
export function RequestForm({
  category,
  currency,
  places,
  limits,
  locale,
}: {
  /** Kökten yaprağa. */
  readonly category: readonly BuyRequestCategory[];
  readonly currency: Currency;
  readonly places: readonly Pick<PlaceView, 'id' | 'name'>[];
  readonly limits: {
    readonly titleMax: number;
    readonly descriptionMax: number;
    readonly days: number;
  };
  readonly locale: Locale;
}) {
  const t = useTranslations('web.buyRequests.form');
  const [state, action] = useActionState(
    createBuyRequestAction.bind(null, category.at(-1)?.id ?? '', currency),
    IDLE as FormState,
  );
  const [title, setTitle] = useState('');
  const [budget, setBudget] = useState('');
  const [placeId, setPlaceId] = useState('');
  const typed = budget.trim() ? parseAmountInput(budget, currency, locale) : null;
  const place = places.find(({ id }) => id === placeId);
  const errors = state.fields ?? {};
  const hints = {
    title: t('nameHint', { max: limits.titleMax }),
    description: t('detailsHint', { max: limits.descriptionMax }),
    budget: t('budgetHint'),
  };
  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <form action={action} className="flex flex-col gap-5" data-testid="wanted-form">
        <Field id="wanted-title" label={t('name')} hint={hints.title} error={errors.title}>
          <Input
            name="title"
            required
            maxLength={limits.titleMax}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            {...fieldAria('wanted-title', errors.title, hints.title)}
          />
        </Field>
        <Field
          id="wanted-description"
          label={t('details')}
          hint={hints.description}
          error={errors.description}
        >
          <Textarea
            name="description"
            rows={5}
            maxLength={limits.descriptionMax}
            defaultValue={state.values?.description ?? ''}
            {...fieldAria('wanted-description', errors.description, hints.description)}
          />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field id="wanted-budget" label={t('budget')} hint={hints.budget} error={errors.budget}>
            <Input
              name="budget"
              inputMode="decimal"
              value={budget}
              onChange={(event) => setBudget(event.target.value)}
              {...fieldAria('wanted-budget', errors.budget, hints.budget)}
            />
          </Field>
          <Field id="wanted-place" label={t('place')} error={errors.placeId}>
            <Select
              name="placeId"
              value={placeId}
              onChange={(event) => setPlaceId(event.target.value)}
              {...fieldAria('wanted-place', errors.placeId)}
            >
              <option value="">{t('anywhere')}</option>
              {places.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <FormAlert state={state} />
        <div className="flex flex-col items-start gap-2">
          <SubmitButton data-testid="wanted-submit">{t('submit')}</SubmitButton>
          <p className="text-xs text-muted-foreground">{t('note', { days: limits.days })}</p>
        </div>
      </form>
      <div className="flex flex-col gap-3 lg:sticky lg:top-24">
        <h2 className="text-sm font-semibold">{t('preview')}</h2>
        <div className="flex min-h-64 max-w-72" data-testid="wanted-preview">
          <RequestNote
            card={{
              title: title.trim() || t('previewTitle'),
              locale,
              category,
              place: place ? [place.name] : [],
              budget: typed ? { amountMinor: typed, currency } : null,
              offerCount: 0,
            }}
            left={limits.days}
            locale={locale}
          />
        </div>
      </div>
    </div>
  );
}
