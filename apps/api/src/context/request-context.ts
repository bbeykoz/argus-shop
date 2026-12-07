import {
  getMarketConfig,
  negotiateLocale,
  parseAcceptLanguage,
  resolveMarketFromHost,
  type MarketHostMap,
} from '@argus/config';
import { isMarket, type Locale, type Market } from '@argus/types';
import { createParamDecorator, type ExecutionContext } from '@nestjs/common';

/** Web/mobil istemcinin açık market ve dil seçimini taşıdığı başlıklar. */
export const MARKET_HEADER = 'x-argus-market';
export const LOCALE_HEADER = 'x-argus-locale';

export interface RequestContext {
  readonly market: Market;
  readonly locale: Locale;
}

export interface ContextSource {
  readonly host?: string | undefined;
  readonly marketHeader?: string | undefined;
  readonly localeHeader?: string | undefined;
  readonly acceptLanguage?: string | undefined;
  readonly langQuery?: string | undefined;
}

/**
 * Market önceliği: açık başlık → alan adı eşlemesi → varsayılan market.
 * Market bir güvenlik sınırı değildir (kullanıcı marketini her zaman değiştirebilir, CLAUDE.md
 * 6.1); yetki kararları ileride kullanıcının kayıtlı marketine göre verilecek.
 *
 * Dil önceliği: `?lang=` → dil başlığı → `Accept-Language` → market varsayılanı.
 */
export function resolveRequestContext(
  source: ContextSource,
  hosts: MarketHostMap,
  defaultMarket: Market,
): RequestContext {
  const headerMarket = source.marketHeader?.trim().toUpperCase();
  const market =
    (isMarket(headerMarket) ? headerMarket : undefined) ??
    resolveMarketFromHost(source.host, hosts) ??
    defaultMarket;

  const candidates = [
    source.langQuery,
    source.localeHeader,
    ...parseAcceptLanguage(source.acceptLanguage),
  ].filter((c): c is string => typeof c === 'string' && c.length > 0);

  return { market, locale: negotiateLocale(market, candidates) };
}

export function marketSummary(context: RequestContext) {
  const config = getMarketConfig(context.market);
  return {
    market: context.market,
    locale: context.locale,
    currency: config.currency,
    timeZone: config.timeZone,
  };
}

interface RequestWithContext {
  argusContext?: RequestContext;
}

/** Controller'da `@Ctx() ctx: RequestContext` ile istek bağlamını verir. */
export const Ctx = createParamDecorator((_data: unknown, execution: ExecutionContext) => {
  const request = execution.switchToHttp().getRequest<RequestWithContext>();
  if (!request.argusContext) {
    throw new Error('RequestContextMiddleware çalışmadı: argusContext yok');
  }
  return request.argusContext;
});

export type { RequestWithContext };
