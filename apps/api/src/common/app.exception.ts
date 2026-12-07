import type { MessageKey, TranslateValues } from '@argus/i18n';
import { HttpException, HttpStatus } from '@nestjs/common';

export interface FieldIssue {
  readonly field: string;
  readonly code: string;
}

/**
 * İstemciye gösterilecek beklenen hata. Mesaj, isteğin diline göre filtrede çevrilir
 * (`AppExceptionFilter`); servisler dil bilmez. `code` istemcinin dallanacağı sabit değerdir.
 */
export class AppException extends HttpException {
  constructor(
    readonly key: MessageKey,
    status: HttpStatus,
    readonly details: {
      readonly values?: TranslateValues;
      readonly fields?: readonly FieldIssue[];
      readonly headers?: Readonly<Record<string, string>>;
    } = {},
  ) {
    super(key, status);
    this.name = 'AppException';
  }
}
