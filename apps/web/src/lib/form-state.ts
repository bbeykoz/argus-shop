/** Server Action formlarının ortak durumu (useActionState). */
export interface FormState<T = undefined> {
  readonly status: 'idle' | 'success' | 'error';
  /** Kullanıcıya gösterilecek genel mesaj (API'den isteğin dilinde gelir). */
  readonly message?: string;
  /** Alan adı → hata mesajı. */
  readonly fields?: Readonly<Record<string, string>>;
  /** Hata sonrası formu yeniden doldurmak için gönderilen değerler (parolalar hariç). */
  readonly values?: Readonly<Record<string, string>>;
  readonly data?: T;
}

export const IDLE = { status: 'idle' } as const satisfies FormState;

export interface ApiErrorLike {
  readonly code: string;
  readonly message: string;
  readonly fields?: readonly { readonly field: string; readonly code: string }[];
}

const KNOWN_CODES = new Set([
  'too_small',
  'too_big',
  'invalid_format',
  'invalid_type',
  'invalid_value',
]);

/**
 * API hatasını form durumuna çevirir. Alan hataları zod kodundan çevrilir (`web.validation.*`);
 * değer yansıtılmaz.
 */
export function errorState<T = undefined>(
  error: ApiErrorLike,
  validation: (code: string) => string,
): FormState<T> {
  const fields: Record<string, string> = {};
  for (const issue of error.fields ?? []) {
    fields[issue.field] ??= validation(KNOWN_CODES.has(issue.code) ? issue.code : 'default');
  }
  return {
    status: 'error',
    message: error.message,
    ...(Object.keys(fields).length > 0 ? { fields } : {}),
  };
}

/** Giriş sonrası dönülecek adres: yalnızca site içi, dil önekli yol (açık yönlendirmeye karşı). */
export function safeNext(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  return /^\/(tr|bg|en)(\/[\w\-/[\]]*)?(\?[\w=&%-]*)?$/.test(value) && !value.includes('//')
    ? value
    : fallback;
}

/** FormData'dan kırpılmış metin; boşsa `undefined`. */
export function text(form: FormData, name: string): string | undefined {
  const value = form.get(name);
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

/** FormData'dan ham metin (parola gibi kırpılmaması gereken alanlar). */
export function raw(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
}
