import { parseMarketHosts } from '@argus/config';
import type { ExecutionContext } from '@nestjs/common';
import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants.js';
import { testEnv } from '../test-env.js';
import { Ctx, marketSummary, resolveRequestContext } from './request-context.js';
import { RequestContextMiddleware } from './request-context.middleware.js';

const hosts = parseMarketHosts('tr.localhost=TR,bg.localhost=BG');

describe('resolveRequestContext', () => {
  it('alan adından marketi, market varsayılanından dili seçer', () => {
    expect(resolveRequestContext({ host: 'bg.localhost:4000' }, hosts, 'TR')).toEqual({
      market: 'BG',
      locale: 'bg',
    });
  });

  it('açık market başlığı alan adını ezer', () => {
    expect(
      resolveRequestContext({ host: 'tr.localhost', marketHeader: 'bg' }, hosts, 'TR').market,
    ).toBe('BG');
  });

  it('geçersiz market başlığını yok sayar', () => {
    expect(
      resolveRequestContext({ host: 'tr.localhost', marketHeader: 'DE' }, hosts, 'BG').market,
    ).toBe('TR');
  });

  it('eşleşme yoksa varsayılan markete düşer', () => {
    expect(resolveRequestContext({ host: 'unknown.example' }, hosts, 'BG')).toEqual({
      market: 'BG',
      locale: 'bg',
    });
  });

  it('dil önceliği: ?lang → başlık → Accept-Language', () => {
    const base = { host: 'bg.localhost', acceptLanguage: 'en-US,en;q=0.9' };
    expect(resolveRequestContext(base, hosts, 'TR').locale).toBe('en');
    expect(resolveRequestContext({ ...base, localeHeader: 'tr' }, hosts, 'TR').locale).toBe('tr');
    expect(
      resolveRequestContext({ ...base, localeHeader: 'tr', langQuery: 'bg' }, hosts, 'TR').locale,
    ).toBe('bg');
  });

  it('market özetini yapılandırmadan üretir', () => {
    expect(marketSummary({ market: 'BG', locale: 'tr' })).toEqual({
      market: 'BG',
      locale: 'tr',
      currency: 'EUR',
      timeZone: 'Europe/Sofia',
    });
  });
});

describe('RequestContextMiddleware', () => {
  it('isteğe bağlam ekler ve Content-Language yazar', () => {
    const middleware = new RequestContextMiddleware(testEnv());
    const req = {
      headers: { host: 'bg.localhost', 'accept-language': 'tr-TR', 'x-argus-locale': ['en', 'bg'] },
      query: { lang: ['bg'] },
    } as never as Parameters<RequestContextMiddleware['use']>[0];
    const setHeader = vi.fn();
    const next = vi.fn();
    middleware.use(req, { setHeader } as never, next);
    expect(req.argusContext).toEqual({ market: 'BG', locale: 'en' });
    expect(setHeader).toHaveBeenCalledWith('Content-Language', 'en');
    expect(next).toHaveBeenCalledOnce();
  });
});

describe('@Ctx()', () => {
  class Probe {
    handler(@Ctx() _ctx: unknown) {}
  }
  const metadata = Reflect.getMetadata(ROUTE_ARGS_METADATA, Probe, 'handler') as Record<
    string,
    { factory: (data: unknown, ctx: ExecutionContext) => unknown }
  >;
  const factory = Object.values(metadata)[0]!.factory;
  const executionFor = (request: object) =>
    ({ switchToHttp: () => ({ getRequest: () => request }) }) as never as ExecutionContext;

  it('bağlamı döner', () => {
    const ctx = { market: 'TR', locale: 'tr' };
    expect(factory(undefined, executionFor({ argusContext: ctx }))).toBe(ctx);
  });

  it('middleware çalışmadıysa hata verir', () => {
    expect(() => factory(undefined, executionFor({}))).toThrow(/argusContext/);
  });
});
