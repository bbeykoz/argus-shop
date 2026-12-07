'use client';

import { Alert, Button, Field, fieldAria, Input, type ButtonProps } from '@argus/ui';
import type { InputHTMLAttributes, ReactNode } from 'react';
import { useFormStatus } from 'react-dom';
import type { FormState } from '../lib/form-state';

/** Gönderim sürerken kilitlenen düğme (çift gönderimi önler). */
export function SubmitButton({ children, disabled, ...props }: Omit<ButtonProps, 'type'>) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending || disabled} aria-busy={pending} {...props}>
      {children}
    </Button>
  );
}

/** Formun genel sonucu: hata veya başarı mesajı. */
export function FormAlert({ state }: { readonly state: FormState<unknown> }) {
  if (state.status === 'idle' || !state.message) return null;
  return <Alert tone={state.status === 'error' ? 'danger' : 'success'}>{state.message}</Alert>;
}

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  readonly name: string;
  readonly label: ReactNode;
  readonly hint?: ReactNode;
  readonly state: FormState<unknown>;
  readonly className?: string;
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
}: TextFieldProps) {
  const id = `field-${name}`;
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
