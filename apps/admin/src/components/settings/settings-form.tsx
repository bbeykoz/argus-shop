'use client';

import { IDLE, type FormState } from '@argus/bff';
import { Alert, Badge, Button, Field, fieldAria, Input, Select, Textarea } from '@argus/ui';
import { formatMoney } from '@argus/i18n';
import type { Currency, Locale } from '@argus/types';
import { useLocale, useTranslations } from 'next-intl';
import { useActionState, useId, useMemo, useState, type ReactNode } from 'react';
import {
  changes,
  containsLocked,
  displayValue,
  equal,
  fieldPaths,
  fieldTree,
  isLocked,
  jsonText,
  labelKey,
  labelPath,
  planPath,
  unitOf,
  valueAt,
  withValue,
  type FieldNode,
  type JsonSchema,
} from '../../lib/settings';
import { asPlans, planLabel } from '../../lib/plan-prices';
import { asSlides } from '../../lib/slides';
import { saveSettingsAction } from '../../server/actions/settings';
import { FormAlert, SubmitButton, TextareaField } from '../form-parts';
import { PlanPricesField } from './plan-prices-field';
import { SlidesField } from './slides-field';

interface Props {
  readonly segment: string;
  readonly section: string;
  readonly schema: JsonSchema;
  /** Kayıtlı geçerli değer (dosya + fark). */
  readonly current: unknown;
  /** Dosyadaki varsayılan. */
  readonly defaults: unknown;
  readonly version: number;
  readonly locked: readonly string[];
  readonly currency: Currency;
}

/**
 * Bölüm formu (ADR-0064): alanlar JSON şemasından üretilir. Değer varsayılandan farklıysa ve
 * henüz kaydedilmediyse işaretlenir; kaydetmeden önce değişiklikler ve gerekçe gösterilir.
 */
export function SettingsForm({
  segment,
  section,
  schema,
  current,
  defaults,
  version,
  locked,
  currency,
}: Props) {
  const t = useTranslations('admin.settings');
  const tl = useTranslations('settings');
  const locale = useLocale() as Locale;
  const planLabel = usePlanLabel();
  const tree = useMemo(() => fieldTree(schema, section), [schema, section]);
  const known = useMemo(() => new Set(fieldPaths(tree)), [tree]);
  const [value, setValue] = useState<unknown>(current);
  const [drafts, setDrafts] = useState<Readonly<Record<string, string>>>({});
  const [errors, setErrors] = useState<Readonly<Record<string, string>>>({});
  const [preview, setPreview] = useState(false);
  // Kayıtlı değer dışarıdan değişirse (geri alma, sıfırlama, kayıt) düzenlenmemiş form ona eşitlenir;
  // bekleyen düzenleme korunur (sürüm çakışması API'de yakalanır).
  const [base, setBase] = useState<unknown>(current);
  if (!equal(base, current)) {
    setBase(current);
    if (equal(value, base) || equal(value, current)) {
      setValue(current);
      setDrafts({});
      setErrors({});
    }
  }
  const [state, action] = useActionState<FormState, FormData>(
    saveSettingsAction.bind(null, segment, section, version),
    IDLE,
  );

  const pending = changes(current, value, section);
  const hasErrors = Object.keys(errors).length > 0;

  const label = (path: string): string => {
    const plan = planLabel(path);
    if (plan) return plan;
    const base = labelPath(path, known);
    const name =
      base.path === section
        ? tl(`sections.${section}` as never)
        : tl(`fields.${labelKey(base.path)}` as never);
    return base.rest ? `${name} › ${base.rest}` : name;
  };

  // Paket fiyatı farkı kuruşla değil, tutar olarak okunur.
  const shown = (path: string, item: unknown): string => {
    if (item === undefined) return t('unset');
    return typeof item === 'number' && planPath(path)?.field.endsWith('Minor')
      ? formatMoney({ amountMinor: item, currency }, locale)
      : displayValue(item);
  };

  const update = (path: string, next: unknown) =>
    setValue((v: unknown) => withValue(v, path, section, next));
  const setDraft = (path: string, text: string | undefined, error: string | undefined) => {
    setDrafts((d) => {
      const { [path]: _, ...rest } = d;
      return text === undefined ? rest : { ...rest, [path]: text };
    });
    setErrors((e) => {
      const { [path]: _, ...rest } = e;
      return error === undefined ? rest : { ...rest, [path]: error };
    });
  };

  const leaf = (node: Exclude<FieldNode, { kind: 'group' }>): ReactNode => {
    const fieldValue = valueAt(value, node.path, section);
    const lock = isLocked(node.path, locked);
    const unit = unitOf(node.path);
    const defaultValue = valueAt(defaults, node.path, section);
    const plans = node.kind === 'plans' ? asPlans(fieldValue) : null;
    if (plans) {
      const issues = Object.entries(state.fields ?? {}).filter(([k]) => k.startsWith(node.path));
      return (
        <fieldset key={node.path} className="col-span-full flex flex-col gap-3">
          <legend className="mb-2 text-base font-semibold">{label(node.path)}</legend>
          {issues.map(([key, message]) => (
            <Alert key={key} tone="danger">
              {message}
            </Alert>
          ))}
          <PlanPricesField
            path={node.path}
            plans={plans}
            defaults={asPlans(defaultValue) ?? []}
            currency={currency}
            drafts={drafts}
            errors={errors}
            onChange={(next) => update(node.path, next)}
            onDraft={setDraft}
          />
        </fieldset>
      );
    }
    const slides = node.kind === 'slides' ? asSlides(fieldValue) : null;
    if (slides) {
      const issues = Object.entries(state.fields ?? {}).filter(([k]) => k.startsWith(node.path));
      return (
        <fieldset key={node.path} className="col-span-full flex flex-col gap-3">
          <legend className="mb-2 text-base font-semibold">{label(node.path)}</legend>
          {[...new Set(issues.map(([, message]) => message))].map((message) => (
            <Alert key={message} tone="danger">
              {message}
            </Alert>
          ))}
          <SlidesField
            path={node.path}
            slides={slides}
            builtInIds={(asSlides(defaultValue) ?? []).map((slide) => slide.id)}
            onChange={(next) => update(node.path, next)}
          />
        </fieldset>
      );
    }
    const notes = [
      ...(lock ? [t('lockedHint')] : []),
      ...(unit ? [t(`units.${unit}`, { currency })] : []),
      ...(equal(fieldValue, defaultValue)
        ? []
        : [t('defaultValue', { value: displayValue(defaultValue) })]),
    ];
    return (
      <LeafField
        key={node.path}
        node={node}
        label={label(node.path)}
        value={fieldValue}
        draft={drafts[node.path]}
        disabled={lock}
        hint={notes.join(' · ') || undefined}
        error={errors[node.path] ?? state.fields?.[node.path]}
        badges={
          <>
            {lock ? <Badge tone="neutral">{t('badges.locked')}</Badge> : null}
            {equal(fieldValue, defaultValue) ? null : (
              <Badge tone="accent">{t('badges.changed')}</Badge>
            )}
            {equal(fieldValue, valueAt(current, node.path, section)) ? null : (
              <Badge tone="primary">{t('badges.unsaved')}</Badge>
            )}
          </>
        }
        onValue={(next) => {
          setDraft(node.path, undefined, undefined);
          update(node.path, next);
        }}
        onDraft={(text, error) => setDraft(node.path, text, error)}
        messages={{ number: t('numberInvalid'), json: t('jsonInvalid'), jsonHint: t('jsonHint') }}
      />
    );
  };

  const render = (node: FieldNode, depth: number): ReactNode => {
    if (node.kind !== 'group') return leaf(node);
    const children = node.children.map((child) => render(child, depth + 1));
    if (depth === 0) return children;
    return (
      <fieldset
        key={node.path}
        className="col-span-full flex flex-col gap-3 rounded-md border border-border p-3"
        data-testid={`setting-${node.path}`}
      >
        <legend className="px-1 text-sm font-semibold">
          {label(node.path)}
          {containsLocked(node.path, locked) || isLocked(node.path, locked) ? (
            <span className="ml-2 align-middle">
              <Badge tone="neutral">{t('badges.containsLocked')}</Badge>
            </span>
          ) : null}
        </legend>
        <div className="grid gap-3 sm:grid-cols-2">{children}</div>
      </fieldset>
    );
  };

  return (
    <form action={action} className="flex flex-col gap-4" noValidate data-testid="settings-form">
      <FormAlert state={state} />
      {state.status === 'error' && state.fields?.[section] ? (
        <Alert tone="danger">{state.fields[section]}</Alert>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">{render(tree, 0)}</div>
      <input type="hidden" name="value" value={JSON.stringify(value) ?? 'null'} />

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={pending.length === 0 || hasErrors}
          onClick={() => setPreview(true)}
          data-testid="settings-preview"
        >
          {t('preview', { count: pending.length })}
        </Button>
        {pending.length > 0 ? (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setValue(current);
              setDrafts({});
              setErrors({});
              setPreview(false);
            }}
          >
            {t('discard')}
          </Button>
        ) : null}
      </div>

      {preview && pending.length > 0 && !hasErrors ? (
        <section
          className="flex flex-col gap-3 rounded-md border border-border p-3"
          data-testid="settings-diff"
        >
          <h2 className="text-base font-semibold">{t('previewTitle')}</h2>
          <table className="w-full text-sm">
            <thead className="text-left text-muted-foreground">
              <tr>
                <th className="py-1 pr-3 font-medium">{t('columns.field')}</th>
                <th className="py-1 pr-3 font-medium">{t('columns.before')}</th>
                <th className="py-1 font-medium">{t('columns.after')}</th>
              </tr>
            </thead>
            <tbody>
              {pending.map((change) => (
                <tr key={change.path} className="border-t border-border align-top">
                  <td className="py-1 pr-3">{label(change.path)}</td>
                  <td className="py-1 pr-3 font-mono text-xs">
                    {shown(change.path, change.before)}
                  </td>
                  <td className="py-1 font-mono text-xs">{shown(change.path, change.after)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <TextareaField
            name="reason"
            label={t('reason')}
            hint={t('reasonHint')}
            state={state}
            rows={2}
          />
          <div>
            <SubmitButton data-testid="settings-save">{t('save')}</SubmitButton>
          </div>
        </section>
      ) : null}
    </form>
  );
}

/** Paket farkının adı: "Perakende · 3 aylık fiyat". */
function usePlanLabel() {
  const t = useTranslations('admin.settings.plans');
  const tPlans = useTranslations('listing.stores.plans');
  return (path: string) => planLabel(path, t as never, tPlans as never);
}

function LeafField({
  node,
  label,
  value,
  draft,
  disabled,
  hint,
  error,
  badges,
  onValue,
  onDraft,
  messages,
}: {
  readonly node: Exclude<FieldNode, { kind: 'group' }>;
  readonly label: string;
  readonly value: unknown;
  readonly draft: string | undefined;
  readonly disabled: boolean;
  readonly hint: string | undefined;
  readonly error: string | undefined;
  readonly badges: ReactNode;
  readonly onValue: (value: unknown) => void;
  readonly onDraft: (text: string, error: string | undefined) => void;
  readonly messages: { readonly number: string; readonly json: string; readonly jsonHint: string };
}) {
  const id = `${useId()}${node.path.replaceAll('.', '-')}`;
  const shownHint =
    node.kind === 'json' || node.kind === 'plans' || node.kind === 'slides'
      ? [messages.jsonHint, hint].filter(Boolean).join(' · ')
      : hint;
  const technical = <span className="font-mono text-xs text-muted-foreground">{node.path}</span>;
  const title = (
    <span className="flex flex-wrap items-center gap-2">
      {label}
      {badges}
    </span>
  );
  const wrap = (control: ReactNode, wide = false) => (
    <div className={wide ? 'col-span-full' : undefined} data-testid={`setting-${node.path}`}>
      <Field id={id} label={title} hint={shownHint} error={error}>
        {control}
      </Field>
      {technical}
    </div>
  );

  switch (node.kind) {
    case 'boolean':
      return (
        <div data-testid={`setting-${node.path}`} className="flex flex-col gap-1">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={value === true}
              disabled={disabled}
              onChange={(event) => onValue(event.target.checked)}
              className="size-4 accent-primary"
            />
            {title}
          </label>
          {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
          {technical}
        </div>
      );
    case 'enum':
      return wrap(
        <Select
          value={typeof value === 'string' ? value : ''}
          disabled={disabled}
          onChange={(event) => onValue(event.target.value)}
          {...fieldAria(id, error, hint)}
        >
          {node.options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </Select>,
      );
    case 'number':
      return wrap(
        <Input
          type="number"
          inputMode="numeric"
          step={node.integer ? 1 : 'any'}
          min={node.min}
          max={node.max}
          value={draft ?? (typeof value === 'number' ? String(value) : '')}
          disabled={disabled}
          onChange={(event) => {
            const text = event.target.value;
            const parsed = Number(text);
            const ok =
              text.trim() !== '' &&
              Number.isFinite(parsed) &&
              (!node.integer || Number.isSafeInteger(parsed));
            if (ok) onValue(parsed);
            else onDraft(text, messages.number);
          }}
          {...fieldAria(id, error, hint)}
        />,
      );
    case 'text':
      return wrap(
        <Input
          value={typeof value === 'string' ? value : ''}
          disabled={disabled}
          onChange={(event) => onValue(event.target.value)}
          {...fieldAria(id, error, hint)}
        />,
      );
    case 'plans':
    case 'slides':
    case 'json':
      return wrap(
        <Textarea
          rows={Math.min(12, Math.max(3, (draft ?? jsonText(value)).split('\n').length))}
          className="font-mono text-xs"
          value={draft ?? jsonText(value)}
          disabled={disabled}
          onChange={(event) => {
            const text = event.target.value;
            try {
              onValue(JSON.parse(text));
              onDraft(text, undefined);
            } catch {
              onDraft(text, messages.json);
            }
          }}
          {...fieldAria(id, error, shownHint)}
        />,
        true,
      );
  }
}
