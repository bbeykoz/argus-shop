import { type CanActivate, type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { AppException } from '../common/app.exception.js';
import type { RequestWithAuth } from './auth.types.js';
import { IS_PUBLIC } from './decorators.js';
import { SessionRevocationService } from './session-revocation.service.js';
import { TokenService } from './token.service.js';

const BEARER = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/;

/**
 * Genel kimlik doğrulama: `@Public()` olmayan her uç `Authorization: Bearer <erişim tokenı>`
 * ister. API yalnızca bearer token kabul eder (çerez yok); web, tokenları kendi sunucusunda
 * httpOnly çerezde tutar (BFF). Bu yüzden API'de CSRF yüzeyi yoktur.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    private readonly revocations: SessionRevocationService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const isPublic = this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<Request & RequestWithAuth>();
    const header = request.headers.authorization;
    const token = typeof header === 'string' ? BEARER.exec(header)?.[1] : undefined;
    const user = token ? await this.tokens.verifyAccess(token) : undefined;
    if (!user || (await this.revocations.isRevoked(user.sessionId))) {
      throw new AppException('common.errors.unauthorized', HttpStatus.UNAUTHORIZED, {
        headers: { 'WWW-Authenticate': 'Bearer' },
      });
    }
    request.authUser = user;
    return true;
  }
}
