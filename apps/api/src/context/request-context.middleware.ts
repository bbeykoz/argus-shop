import { Inject, Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { ENV, type Env } from '../config/env.js';
import {
  LOCALE_HEADER,
  MARKET_HEADER,
  resolveRequestContext,
  type RequestWithContext,
} from './request-context.js';

function firstHeader(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  constructor(@Inject(ENV) private readonly env: Env) {}

  use(req: Request & RequestWithContext, res: Response, next: NextFunction): void {
    const lang = req.query['lang'];
    req.argusContext = resolveRequestContext(
      {
        host: firstHeader(req.headers.host),
        marketHeader: firstHeader(req.headers[MARKET_HEADER]),
        localeHeader: firstHeader(req.headers[LOCALE_HEADER]),
        acceptLanguage: firstHeader(req.headers['accept-language']),
        langQuery: typeof lang === 'string' ? lang : undefined,
      },
      this.env.MARKET_HOSTS,
      this.env.DEFAULT_MARKET,
    );
    res.setHeader('Content-Language', req.argusContext.locale);
    res.setHeader('Vary', 'Accept-Language, X-Argus-Market, X-Argus-Locale, Host');
    next();
  }
}
