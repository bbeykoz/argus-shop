import { getMarketConfig } from '@argus/config';
import { createTranslator } from '@argus/i18n';
import { type ArgumentsHost, Catch, Inject } from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { SentryGlobalFilter } from '@sentry/nestjs/setup';
import type { Response } from 'express';
import { ENV, type Env } from '../config/env.js';
import type { RequestWithContext } from '../context/request-context.js';
import { AppException } from './app.exception.js';

/**
 * Tek genel hata filtresi:
 * - `AppException` ve rate limit hataları isteğin dilinde `{ statusCode, code, message, fields? }`
 *   olarak döner.
 * - Diğer her şey Sentry filtresine gider (beklenmeyen hatalar raporlanır, ayrıntı sızdırılmaz).
 *
 * Nest'te birden fazla genel filtrenin sırası belirsiz olduğu için tek filtrede birleştirildi.
 */
@Catch()
export class AppExceptionFilter extends SentryGlobalFilter {
  constructor(@Inject(ENV) private readonly env: Env) {
    super();
  }

  override catch(exception: unknown, host: ArgumentsHost): void {
    if (host.getType() !== 'http') return super.catch(exception, host);

    let app: AppException | undefined;
    if (exception instanceof AppException) app = exception;
    else if (exception instanceof ThrottlerException) {
      app = new AppException('common.errors.tooManyRequests', exception.getStatus());
    }
    if (!app) return super.catch(exception, host);

    const http = host.switchToHttp();
    const request = http.getRequest<RequestWithContext>();
    const response = http.getResponse<Response>();
    const locale =
      request.argusContext?.locale ?? getMarketConfig(this.env.DEFAULT_MARKET).defaultLocale;
    const t = createTranslator(locale);

    for (const [name, value] of Object.entries(app.details.headers ?? {})) {
      response.setHeader(name, value);
    }
    response.status(app.getStatus()).json({
      statusCode: app.getStatus(),
      code: app.key,
      message: t(app.key, app.details.values),
      ...(app.details.fields ? { fields: app.details.fields } : {}),
    });
  }
}
