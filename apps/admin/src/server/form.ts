import { errorState, type FormState } from '@argus/bff';
import { getTranslations } from 'next-intl/server';
import type { ApiError } from './api';

/** API hatasını, alan hataları isteğin dilinde çevrilmiş form durumuna çevirir. */
export async function failure<T = undefined>(
  error: ApiError,
  values?: Readonly<Record<string, string>>,
): Promise<FormState<T>> {
  const t = await getTranslations('web.validation');
  return { ...errorState<T>(error, (code) => t(code)), ...(values ? { values } : {}) };
}

export function success<T = undefined>(message?: string, data?: T): FormState<T> {
  return {
    status: 'success',
    ...(message ? { message } : {}),
    ...(data === undefined ? {} : { data }),
  };
}
