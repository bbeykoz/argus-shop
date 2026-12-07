import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { AuthUser, RequestWithAuth } from './auth.types.js';

export const IS_PUBLIC = 'argus:isPublic';
export const AUTH_THROTTLE = 'argus:authThrottle';

/** Kimlik doğrulama gerektirmeyen uç (health, giriş, kayıt...). Varsayılan: korumalı. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Kimlik uçları için daha sıkı rate limit (`auth` throttler'ı; AUTH_THROTTLE_* değişkenleri). */
export const AuthThrottle = () => SetMetadata(AUTH_THROTTLE, true);

/** Controller'da `@CurrentUser() user: AuthUser`. */
export const CurrentUser = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const user = context.switchToHttp().getRequest<RequestWithAuth>().authUser;
  if (!user) throw new Error('JwtAuthGuard çalışmadı: authUser yok');
  return user satisfies AuthUser;
});
