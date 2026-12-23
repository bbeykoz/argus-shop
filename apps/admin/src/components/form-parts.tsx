'use client';

import type { FormState } from '@argus/bff';
import {
  Alert,
  Button,
  Field,
  fieldAria,
  Input,
  Select,
  Textarea,
  type ButtonProps,
} from '@argus/ui';
import {
  useId,
  useSyncExternalStore,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react';
import { useFormStatus } from 'react-dom';

const noSubscribe = () => () => {};

/**
 * Sunucu çiziminde ve hidrasyon sırasında false, React devraldıktan sonra true. Gönder düğmeleri
 * bununla kilitlenir: hidrasyon bitmeden tıklanan form tarayıcının yerel POST'uyla gider ve
 * Server Action'ın istemci akışı (durum, hata, yönlendirme) atlanır.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
}

/** Gönderim sürerken kilitlenen düğme (çift gönderimi önler). */
export function SubmitButton({ children, disabled, ...props }: Omit<ButtonProps, 'type'>) {
  const { pending } = useFormStatus();
  // Hidrasyondan önce kilitli: erken tıklama Server Action'ı tarayıcının yerel POST'uyla gönderir.
  const hydrated = useHydrated();
  return (
    <Button
      type="submit"
      disabled={pending || disabled || !hydrated}
      aria-busy={pending}
      {...props}
    >
      {children}
    </Button>
  );
}

/** Formun genel sonucu: hata veya başarı mesajı. */
export function FormAlert({ state }: { readonly state: FormState<unknown> }) {
  if (state.status === 'idle' || !state.message) return null;
  return <Alert tone={state.status === 'error' ? 'danger' : 'success'}>{state.message}</Alert>;
}

/** Hata sonrası gönderilen değer, yoksa kayıttaki değer. */
export function initial(state: FormState<unknown>, name: string, current?: string | number | null) {
  return state.values?.[name] ?? (current === null || current === undefined ? '' : String(current));
}

interface FieldBase {
  readonly name: string;
  readonly label: ReactNode;
  readonly hint?: ReactNode;
  readonly state: FormState<unknown>;
  readonly className?: string;
}

/** Sayfada aynı adlı alanlar birden çok formda olabilir (ör. üç dilde ad): kimlik benzersiz. */
function useFieldId(name: string): string {
  return `${useId()}${name.replace(/\./g, '-')}`;
}

/** Etiketli metin alanı; hata ve önceki değer form durumundan gelir. */
export function TextField({
  name,
  label,
  hint,
  state,
  className,
  defaultValue,
  ...props
}: FieldBase & Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'name'>) {
  const id = useFieldId(name);
  const error = state.fields?.[name];
  return (
    <Field id={id} label={label} hint={hint} error={error} className={className}>
      <Input
        name={name}
        defaultValue={state.values?.[name] ?? defaultValue}
        {...fieldAria(id, error, hint)}
        {...props}
      />
    </Field>
  );
}

export function SelectField({
  name,
  label,
  hint,
  state,
  className,
  defaultValue,
  children,
  ...props
}: FieldBase & Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id' | 'name'>) {
  const id = useFieldId(name);
  const error = state.fields?.[name];
  return (
    <Field id={id} label={label} hint={hint} error={error} className={className}>
      <Select
        name={name}
        defaultValue={state.values?.[name] ?? defaultValue}
        {...fieldAria(id, error, hint)}
        {...props}
      >
        {children}
      </Select>
    </Field>
  );
}

export function TextareaField({
  name,
  label,
  hint,
  state,
  className,
  defaultValue,
  rows,
}: FieldBase & { readonly defaultValue?: string; readonly rows?: number }) {
  const id = useFieldId(name);
  const error = state.fields?.[name];
  return (
    <Field id={id} label={label} hint={hint} error={error} className={className}>
      <Textarea
        name={name}
        rows={rows}
        defaultValue={state.values?.[name] ?? defaultValue}
        {...fieldAria(id, error, hint)}
      />
    </Field>
  );
}

/** Onay kutusu. Gönderilmeyen değer (işaretsiz) sunucuda `false` sayılır. */
export function CheckboxField({
  name,
  label,
  state,
  defaultChecked,
}: {
  readonly name: string;
  readonly label: ReactNode;
  readonly state: FormState<unknown>;
  readonly defaultChecked?: boolean;
}) {
  const fromState = state.values ? state.values[name] === 'on' : undefined;
  return (
    <label className="flex items-center gap-2 text-sm">
      <input
        type="checkbox"
        name={name}
        defaultChecked={fromState ?? defaultChecked}
        className="size-4 accent-primary"
      />
      {label}
    </label>
  );
}
