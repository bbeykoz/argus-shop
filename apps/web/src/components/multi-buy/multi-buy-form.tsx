'use client';

import { IDLE, type FormState } from '@argus/bff';
import { MULTI_BUY_KINDS, type MultiBuyKind, type MultiBuyRule } from '@argus/config';
import { formatMoney } from '@argus/i18n';
import type { Locale } from '@argus/types';
import { Field, fieldAria, Select } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { startTransition, useActionState, useState, type ReactNode } from 'react';
import { bundleOf, gainText, payOptions, type MyMultiBuys } from '../../lib/multi-buy';
import { createMultiBuyAction } from '../../server/actions/multi-buy';
import { FormAlert, SubmitButton, TextField } from '../form-parts';
import { MultiBuyStub } from './multi-buy-stub';

const EMPTY = {
  kind: 'BUY_PAY' as MultiBuyKind,
  buy: '3',
  pay: '2',
  count: '3',
  percent: '10',
  category: '',
  days: '30',
};

/** Kampanya açma formu: kural değiştikçe satıcının kendi ürünleriyle örnek hesap yapılır. */
export function MultiBuyForm({
  data,
  locale,
}: {
  readonly data: Pick<MyMultiBuys, 'limits' | 'products' | 'categories' | 'samples'>;
  readonly locale: Locale;
}) {
  const t = useTranslations('web.multiBuy');
  const { limits, categories, samples } = data;
  const [state, action, pending] = useActionState<FormState, FormData>(createMultiBuyAction, IDLE);
  const [draft, setDraft] = useState(EMPTY);
  // Kampanya açılınca form başa döner; sonuç mesajı kalır.
  const [handled, setHandled] = useState(state);
  if (state !== handled) {
    setHandled(state);
    if (state.status === 'success') setDraft(EMPTY);
  }
  const set = (name: keyof typeof draft) => (event: { readonly target: { value: string } }) =>
    setDraft({ ...draft, [name]: event.target.value });
  const buyPay = draft.kind === 'BUY_PAY';
  const maxPercent = limits.maxShareBps / 100;
  const pays = payOptions(Number(draft.buy), limits.maxShareBps);
  const pay = pays.includes(Number(draft.pay)) ? Number(draft.pay) : pays.at(-1)!;
  const rule: MultiBuyRule = buyPay
    ? { kind: 'BUY_PAY', minQuantity: Number(draft.buy), payQuantity: pay, percentBps: null }
    : {
        kind: 'QUANTITY',
        minQuantity: Number(draft.count),
        payQuantity: null,
        percentBps: Math.min(Math.max(Math.trunc(Number(draft.percent)) || 1, 1), maxPercent) * 100,
      };
  const counts = Array.from({ length: limits.maxQuantity - 1 }, (_, i) => i + 2);
  const buys = counts.filter((count) => payOptions(count, limits.maxShareBps).length > 0);
  const example = samples
    .filter(({ categoryKeys }) => !draft.category || categoryKeys.includes(draft.category))
    .slice(0, rule.minQuantity);

  const numbers = (values: readonly number[]) =>
    values.map((value) => (
      <option key={value} value={value}>
        {value}
      </option>
    ));

  return (
    <form
      // `action` ile gönderilen formu React sıfırlar ve seçim kutuları ekrandaki seçimden kopar.
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        startTransition(() => action(form));
      }}
      className="flex flex-col gap-5"
      noValidate
      data-testid="multi-buy-form"
    >
      <FormAlert state={state} />
      <fieldset className="flex flex-col gap-2 sm:flex-row sm:gap-3">
        <legend className="mb-2 text-sm font-medium">{t('form.kind')}</legend>
        {MULTI_BUY_KINDS.map((kind) => (
          <label
            key={kind}
            className="flex flex-1 cursor-pointer items-center gap-2 rounded-xl border-2 border-border p-3 text-sm font-semibold has-checked:border-primary has-checked:bg-primary/10"
          >
            <input
              type="radio"
              name="kind"
              value={kind}
              checked={draft.kind === kind}
              onChange={() => setDraft({ ...draft, kind })}
              className="size-4 accent-primary"
              data-testid={`multi-buy-kind-${kind}`}
            />
            {t(`form.kinds.${kind}`)}
          </label>
        ))}
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        {buyPay ? (
          <>
            <Choice
              name="buy"
              label={t('form.buy')}
              value={draft.buy}
              state={state}
              onChange={set('buy')}
            >
              {numbers(buys)}
            </Choice>
            <Choice
              name="pay"
              label={t('form.pay')}
              value={pay}
              state={state}
              onChange={set('pay')}
            >
              {numbers(pays)}
            </Choice>
          </>
        ) : (
          <>
            <Choice
              name="count"
              label={t('form.count')}
              value={draft.count}
              state={state}
              onChange={set('count')}
            >
              {numbers(counts)}
            </Choice>
            <TextField
              name="percent"
              label={t('form.percent')}
              hint={t('form.percentHint', { max: maxPercent })}
              state={state}
              value={draft.percent}
              onChange={set('percent')}
              inputMode="numeric"
            />
          </>
        )}
        <Choice
          name="category"
          label={t('form.scope')}
          value={draft.category}
          state={state}
          onChange={set('category')}
        >
          <option value="">{t('form.scopeAll', { count: data.products })}</option>
          {categories.map(({ key, name, products }) => (
            <option key={key} value={key}>
              {t('form.scopeOption', { name, count: products })}
            </option>
          ))}
        </Choice>
        <TextField
          name="days"
          label={t('form.days')}
          hint={t('form.daysHint', { max: limits.maxDays })}
          state={state}
          value={draft.days}
          onChange={set('days')}
          inputMode="numeric"
        />
      </div>
      <section
        aria-label={t('form.preview')}
        className="flex flex-col gap-3 rounded-xl border border-dashed border-border bg-muted/40 p-4"
        data-testid="multi-buy-preview"
      >
        <h3 className="text-sm font-semibold text-muted-foreground">{t('form.preview')}</h3>
        <p className="flex flex-wrap items-center gap-3">
          <MultiBuyStub rule={rule} size="lg" />
          <span className="text-sm">{gainText(t, rule)}</span>
        </p>
        {example.length >= rule.minQuantity ? (
          <Example rule={rule} products={example} locale={locale} />
        ) : (
          <p className="text-sm text-muted-foreground">
            {t('form.noExample', { count: rule.minQuantity })}
          </p>
        )}
      </section>
      <p className="text-xs text-muted-foreground">{t('form.cost')}</p>
      <SubmitButton disabled={pending} className="self-start" data-testid="multi-buy-create">
        {t('form.create')}
      </SubmitButton>
    </form>
  );
}

function Choice({
  name,
  label,
  state,
  ...props
}: {
  readonly name: string;
  readonly label: string;
  readonly value: string | number;
  readonly state: FormState;
  readonly onChange: (event: { readonly target: { value: string } }) => void;
  readonly children: ReactNode;
}) {
  const id = `field-${name}`;
  const error = state.fields?.[name];
  return (
    <Field id={id} label={label} error={error}>
      <Select name={name} {...fieldAria(id, error)} data-testid={`multi-buy-${name}`} {...props} />
    </Field>
  );
}

function Example({
  rule,
  products,
  locale,
}: {
  readonly rule: MultiBuyRule;
  readonly products: MyMultiBuys['samples'];
  readonly locale: Locale;
}) {
  const t = useTranslations('web.multiBuy');
  const { before, after, free } = bundleOf(
    rule,
    products.map((product) => product.price.amountMinor),
  );
  const { currency } = products[0]!.price;
  const money = (amountMinor: number) => formatMoney({ amountMinor, currency }, locale);
  return (
    <>
      <ul className="flex flex-wrap gap-2">
        {products.map((product, i) => (
          <li key={product.id} className="flex w-20 flex-col gap-1 text-center text-xs">
            <span className="relative block aspect-square overflow-hidden rounded-lg bg-muted">
              {product.cover ? (
                // Depodaki 320 px küçük görsel.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={product.cover}
                  alt={product.title}
                  width={80}
                  height={80}
                  className="size-full object-cover"
                />
              ) : null}
              {free.has(i) ? (
                <span className="absolute inset-x-0 bottom-0 bg-trust py-0.5 font-black text-trust-foreground">
                  {t('free')}
                </span>
              ) : null}
            </span>
            <span className="tabular-nums">{money(product.price.amountMinor)}</span>
          </li>
        ))}
      </ul>
      <p className="text-sm font-semibold text-trust">
        {t('form.example', { before: money(before), after: money(after) })}
      </p>
    </>
  );
}
