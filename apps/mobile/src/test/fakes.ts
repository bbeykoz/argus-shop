import type { StoredSession, TokenStore } from '../lib/api/client';

export interface FakeCall {
  readonly url: string;
  readonly method: string;
  readonly headers: Record<string, string>;
  readonly body: unknown;
}

export type FakeReply = { readonly status: number; readonly body?: unknown } | Error;
export type FakeRoute = (call: FakeCall) => FakeReply | Promise<FakeReply>;

/** Yol + yöntem eşlemeli sahte `fetch`. Eşleşmeyen istek 404 döner. */
export function fakeFetch(routes: Record<string, FakeRoute>) {
  const calls: FakeCall[] = [];
  const impl = jest.fn(async (input: string, init: RequestInit = {}) => {
    const url = new URL(input);
    const call: FakeCall = {
      url: url.pathname + url.search,
      method: init.method ?? 'GET',
      headers: { ...(init.headers as Record<string, string>) },
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
    };
    calls.push(call);
    const route = routes[`${call.method} ${url.pathname}`];
    const reply = route
      ? await route(call)
      : { status: 404, body: { code: 'common.errors.notFound', message: 'yok' } };
    if (reply instanceof Error) throw reply;
    const text = reply.body === undefined ? '' : JSON.stringify(reply.body);
    return {
      ok: reply.status >= 200 && reply.status < 300,
      status: reply.status,
      text: async () => text,
      json: async () => JSON.parse(text),
    } as Response;
  });
  return { fetch: impl as unknown as typeof fetch, calls };
}

export function memoryTokens(initial: StoredSession | null = null): TokenStore & {
  current(): StoredSession | null;
} {
  let value = initial;
  return {
    get: async () => value,
    set: async (session) => {
      value = session;
    },
    clear: async () => {
      value = null;
    },
    current: () => value,
  };
}

export const SESSION: StoredSession = {
  accessToken: 'access-1',
  refreshToken: 'refresh-1',
  refreshTokenExpiresAt: '2099-01-01T00:00:00.000Z',
};

export function tokenPair(n: number) {
  return {
    tokenType: 'Bearer',
    accessToken: `access-${n}`,
    expiresIn: 900,
    refreshToken: `refresh-${n}`,
    refreshTokenExpiresAt: '2099-01-01T00:00:00.000Z',
  };
}
