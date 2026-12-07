import { getTranslations } from 'next-intl/server';
import { revalidatePath } from 'next/cache';
import { errorState, type FormState } from '../lib/form-state';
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

/** Değişiklikten sonra sayfaları (başlık dahil) yeniden çizer. */
export function refreshPages(): void {
  revalidatePath('/', 'layout');
}
