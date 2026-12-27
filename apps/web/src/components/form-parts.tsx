'use client';

import { Alert, Button, Field, fieldAria, Input, type ButtonProps } from '@argus/ui';
import { useSyncExternalStore, type InputHTMLAttributes, type ReactNode } from 'react';
import { useFormStatus } from 'react-dom';
import type { FormState } from '@argus/bff';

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

export interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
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
  // Aynı sayfada aynı adlı alanı olan iki form varsa biri kendi kimliğini verir.
  id = `field-${name}`,
  ...props
}: TextFieldProps) {
  const error = state.fields?.[name];
  return (
    <Field id={id} label={label} hint={hint} error={error} className={className}>
      <Input
        name={name}
        // Değeri dışarıdan yönetilen alanda varsayılan verilmez.
        {...(props.value === undefined
          ? { defaultValue: state.values?.[name] ?? defaultValue }
          : {})}
        {...fieldAria(id, error, hint)}
        {...props}
      />
    </Field>
  );
}
