import { errorState } from '@argus/bff';
import type { TFunction } from 'i18next';
import type { ApiError } from './api/types';

export interface FormErrors {
  readonly message?: string | undefined;
  readonly fields: Readonly<Record<string, string>>;
}

export const NO_ERRORS: FormErrors = { fields: {} };

/**
 * API hatasını ekran mesajı ve alan hatalarına çevirir. Alan hataları zod kodundan
 * (`mobile:validation.*`) çevrilir; genel mesaj API'den kullanıcının dilinde gelir. Alan hatası
 * varsa genel mesaj gösterilmez (aynı şey iki kez söylenmesin).
 */
export function formErrors(error: ApiError, t: TFunction): FormErrors {
  const state = errorState(error, (code) => t(`mobile:validation.${code}`));
  const fields = state.fields ?? {};
  return { message: Object.keys(fields).length > 0 ? undefined : state.message, fields };
}
