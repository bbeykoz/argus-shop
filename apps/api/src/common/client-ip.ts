import { isIP } from 'node:net';
import type { NextFunction, Request, Response } from 'express';

/**
 * Kenar vekil başlığındaki istemci IP'sini `req.ip` ve `req.ips` olarak yazar (ADR-0081). Rate
 * limit, giriş kilidi ve istek kaydı bu değerleri okur. Başlık yoksa veya geçerli tek bir IP
 * değilse Express'in `trust proxy` sonucu kalır.
 */
export function edgeClientIp(header: string) {
  return (request: Request, _response: Response, next: NextFunction): void => {
    const value = request.headers[header];
    const ip = typeof value === 'string' ? value.trim() : '';
    if (isIP(ip) !== 0) {
      Object.defineProperty(request, 'ip', { value: ip, configurable: true });
      Object.defineProperty(request, 'ips', { value: [ip], configurable: true });
    }
    next();
  };
}
