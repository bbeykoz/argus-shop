import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

/** İsteğin istemci bilgisi: IP (güvenilen vekil ayarına göre) ve kısaltılmış User-Agent. */
export interface RequestMeta {
  readonly ip: string;
  readonly userAgent: string | undefined;
}

const MAX_USER_AGENT = 400;

export function requestMeta(request: Pick<Request, 'ip' | 'headers'>): RequestMeta {
  const userAgent = request.headers['user-agent'];
  return {
    ip: request.ip ?? 'unknown',
    userAgent: typeof userAgent === 'string' ? userAgent.slice(0, MAX_USER_AGENT) : undefined,
  };
}

export const Meta = createParamDecorator((_data: unknown, context: ExecutionContext) =>
  requestMeta(context.switchToHttp().getRequest<Request>()),
);
