'use client';

import { IDLE, type FormState } from '@argus/bff';
import { formatMoney } from '@argus/i18n';
import type { Locale } from '@argus/types';
import { Card, Field, fieldAria, Textarea } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';
import { LIMITS } from '../../lib/limits';
import type { MoneyView } from '../../lib/listing-api';
import {
  suggestSlug,
  type StoreInvite,
  type StoreMethod,
  type StorePlanView,
  type StoreView,
} from '../../lib/stores';
import {
  createInviteAction,
  joinStoreAction,
  purchaseStoreAction,
  saveStoreAction,
  uploadStoreImageAction,
} from '../../server/actions/stores';
import { FilePicker } from '../file-picker';
import { FormAlert, SubmitButton, TextField } from '../form-parts';

/** Vitrin formu: ad yazılınca adres önerilir (adres elle değiştirilmediyse). */
export function StoreForm({ store }: { readonly store: StoreView | null }) {
  const t = useTranslations('web.store.form');
  const [state, action] = useActionState<FormState, FormData>(saveStoreAction, IDLE);
  const [slug, setSlug] = useState(state.values?.slug ?? store?.slug ?? '');
  const [touched, setTouched] = useState(Boolean(store));
  const aboutError = state.fields?.about;
  return (
    <form action={action} className="flex flex-col gap-4" data-testid="store-form">
      <FormAlert state={state} />
      <TextField
        name="name"
        label={t('name')}
        state={state}
        defaultValue={store?.name}
        maxLength={80}
        required
        onChange={(event) => {
          if (!touched) setSlug(suggestSlug(event.target.value));
        }}
      />
      <TextField
        name="slug"
        label={t('slug')}
        hint={t('slugHint')}
        state={state}
        value={slug}
        onChange={(event) => {
          setTouched(true);
          setSlug(event.target.value.toLowerCase());
        }}
        minLength={3}
        maxLength={40}
        pattern="[a-z0-9\-]{3,40}"
        required
      />
      <Field id="field-about" label={t('about')} error={aboutError}>
        <Textarea
          name="about"
          rows={4}
          maxLength={1000}
          defaultValue={state.values?.about ?? store?.about ?? ''}
          {...fieldAria('field-about', aboutError)}
        />
      </Field>
      <TextField
        name="city"
        label={t('city')}
        state={state}
        defaultValue={store?.city ?? ''}
        maxLength={100}
      />
      <SubmitButton className="self-start" data-testid="store-save">
        {store ? t('save') : t('create')}
      </SubmitButton>
    </form>
  );
}

/** Logo veya kapak görseli. */
export function StoreImageForm({ image }: { readonly image: 'logo' | 'cover' }) {
  const t = useTranslations('web.store.form');
  const [state, action] = useActionState<FormState, FormData>(
    uploadStoreImageAction.bind(null, image),
    IDLE,
  );
  const error = state.fields?.image;
  const id = `field-store-${image}`;
  const hint = t('imageHint', { megabytes: LIMITS.avatarMegabytes });
  return (
    <form
      action={action}
      className="flex min-w-0 flex-col gap-2"
      data-testid={`store-${image}-form`}
    >
      <FormAlert state={state} />
      <Field id={id} label={t(image)} hint={hint} error={error}>
        <FilePicker
          name="image"
          accept={LIMITS.avatarTypes}
          required
          {...fieldAria(id, error, hint)}
        />
      </Field>
      <SubmitButton variant="outline" size="sm" className="self-start">
        {t('upload')}
      </SubmitButton>
    </form>
  );
}

/**
 * Plan alımı (Faz 8f): plan ve dönem tek seçimde, yöntem kart veya cüzdan. Görülen fiyat
 * gönderilir; arada değiştiyse API satın almaz ve sayfa yeni fiyatla çizilir. Bakiye yetmezse cüzdan kapanır.
 */
export function StorePlansForm(props: {
  readonly plans: readonly StorePlanView[];
  readonly wallet: MoneyView;
  readonly locale: Locale;
  readonly idempotencyKey: string;
  readonly categoryName: Readonly<Record<string, string>>;
}) {
  const t = useTranslations('web.store.plans');
  const tPlans = useTranslations('listing.stores.plans');
  const [state, action] = useActionState<FormState, FormData>(purchaseStoreAction, IDLE);
  const first = props.plans[0];
  const [choice, setChoice] = useState(first ? `${first.code}:${first.periods[0]!.months}` : '');
  const [method, setMethod] = useState<StoreMethod>('CARD');
  const [code, months] = choice.split(':');
  const selected = props.plans
    .find((p) => p.code === code)
    ?.periods.find((p) => p.months === Number(months));
  const walletShort = !selected || selected.price.amountMinor > props.wallet.amountMinor;
  const chosen: StoreMethod = method === 'WALLET' && walletShort ? 'CARD' : method;
  const money = (value: MoneyView) => formatMoney(value, props.locale);

  return (
    <form action={action} className="flex flex-col gap-4" data-testid="store-plans-form">
      <FormAlert state={state} />
      <input type="hidden" name="idempotencyKey" value={props.idempotencyKey} />
      <input type="hidden" name="expectedPriceMinor" value={selected?.price.amountMinor ?? ''} />
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {props.plans.map((plan) => (
          <li key={plan.code}>
            <Card className="flex h-full flex-col gap-2" data-testid={`store-plan-${plan.code}`}>
              <h3 className="font-semibold">{tPlans(`${plan.code}.name`)}</h3>
              <p className="text-sm text-muted-foreground">{tPlans(`${plan.code}.description`)}</p>
              <ul className="flex flex-col gap-1 text-sm">
                {Object.entries(plan.quotas).map(([root, quota]) => (
                  <li key={root}>
                    {t('quota', { count: quota, category: props.categoryName[root] ?? root })}
                  </li>
                ))}
                {plan.monthlyCredit.amountMinor > 0 ? (
                  <li>{t('credit', { amount: money(plan.monthlyCredit) })}</li>
                ) : null}
                {plan.seats > 0 ? <li>{t('seats', { count: plan.seats })}</li> : null}
              </ul>
              <fieldset className="mt-auto flex flex-col gap-1">
                <legend className="sr-only">{t('period')}</legend>
                {plan.periods.map((period) => {
                  const value = `${plan.code}:${period.months}`;
                  return (
                    <label key={value} className="flex items-center gap-2 text-sm">
                      <input
                        type="radio"
                        name="choice"
                        value={value}
                        checked={choice === value}
                        onChange={() => setChoice(value)}
                        data-testid={`store-choice-${plan.code}-${period.months}`}
                      />
                      {t('option', { months: period.months, price: money(period.price) })}
                    </label>
                  );
                })}
              </fieldset>
            </Card>
          </li>
        ))}
      </ul>
      <fieldset className="flex flex-col gap-2">
        <legend className="font-semibold">{t('method')}</legend>
        {(['CARD', 'WALLET'] as const).map((m) => (
          <label key={m} className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="method"
              value={m}
              checked={chosen === m}
              disabled={m === 'WALLET' && walletShort}
              onChange={() => setMethod(m)}
              data-testid={`store-method-${m}`}
            />
            {m === 'CARD' ? t('card') : t('wallet', { balance: money(props.wallet) })}
          </label>
        ))}
      </fieldset>
      <p className="text-xs text-muted-foreground">{t('terms')}</p>
      <SubmitButton className="self-start" disabled={!selected} data-testid="store-buy">
        {selected ? t('buy', { amount: money(selected.price) }) : t('choose')}
      </SubmitButton>
    </form>
  );
}

/** Davet kodu üretir; kod yalnızca bir kez gösterilir. */
export function InviteForm({ disabled }: { readonly disabled: boolean }) {
  const t = useTranslations('web.store.team');
  const [state, action] = useActionState<FormState<StoreInvite>, FormData>(
    createInviteAction,
    IDLE as FormState<StoreInvite>,
  );
  return (
    <form action={action} className="flex flex-col gap-2">
      {state.status === 'error' ? <FormAlert state={state} /> : null}
      {state.status === 'success' && state.data ? (
        <div
          className="flex flex-col gap-1 rounded-lg bg-muted p-3"
          data-testid="store-invite-code"
        >
          <p className="text-sm">{t('inviteShowOnce')}</p>
          <p className="font-mono text-xl font-bold tracking-widest" data-testid="invite-code">
            {state.data.code}
          </p>
        </div>
      ) : null}
      <SubmitButton
        variant="outline"
        className="self-start"
        disabled={disabled}
        data-testid="store-invite"
      >
        {t('invite')}
      </SubmitButton>
    </form>
  );
}

/** Çalışan: davet koduyla katılır. */
export function JoinStoreForm() {
  const t = useTranslations('web.store.memberships');
  const [state, action] = useActionState<FormState, FormData>(joinStoreAction, IDLE);
  return (
    <form action={action} className="flex flex-col gap-3" data-testid="store-join-form">
      <FormAlert state={state} />
      <TextField
        name="code"
        label={t('code')}
        hint={t('codeHint')}
        state={state}
        autoComplete="off"
        maxLength={20}
        required
      />
      <SubmitButton variant="outline" className="self-start" data-testid="store-join">
        {t('join')}
      </SubmitButton>
    </form>
  );
}
