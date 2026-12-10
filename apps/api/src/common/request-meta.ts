import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

/** İsteğin istemci bilgisi: IP (güvenilen vekil ayarına göre) ve kısaltılmış User-Agent. */
export interface RequestMeta {
  readonly ip: string;
  readonly userAgent: string | undefined;
  /**
   * İstemcinin rastgele cihaz kimliği (`X-Argus-Device`; web birinci taraf çerezi, mobil kurulum
   * kimliği). Yalnızca dolandırıcılık skorunda, özetlenerek kullanılır (ADR-0047).
   */
  readonly deviceId?: string;
}

const MAX_USER_AGENT = 400;
/** Rastgele kimlik biçimi (UUID dahil); başka değer yok sayılır. */
const DEVICE_ID = /^[A-Za-z0-9_-]{16,64}$/;

export function requestMeta(request: Pick<Request, 'ip' | 'headers'>): RequestMeta {
  const userAgent = request.headers['user-agent'];
  const device = request.headers['x-argus-device'];
  return {
    ip: request.ip ?? 'unknown',
    userAgent: typeof userAgent === 'string' ? userAgent.slice(0, MAX_USER_AGENT) : undefined,
    ...(typeof device === 'string' && DEVICE_ID.test(device) ? { deviceId: device } : {}),
  };
}

export const Meta = createParamDecorator((_data: unknown, context: ExecutionContext) =>
  requestMeta(context.switchToHttp().getRequest<Request>()),
);
