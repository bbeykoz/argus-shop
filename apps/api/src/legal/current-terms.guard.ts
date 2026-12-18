import {
  type CanActivate,
  type ExecutionContext,
  HttpStatus,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { RequestWithAuth } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { pendingConsents } from './legal-documents.js';

export const REQUIRE_CURRENT_TERMS = 'argus:requireCurrentTerms';

/**
 * Güncel sözleşmenin kabulünü isteyen uç (Faz 9a, ADR-0066): ilan yayını ve güvenli ödemeli
 * sipariş. Yeniden onay isteyen yeni sürüm kabul edilene kadar `403`.
 */
export const RequireCurrentTerms = () => SetMetadata(REQUIRE_CURRENT_TERMS, true);

@Injectable()
export class CurrentTermsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly databases: DatabaseRouter,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const required = this.reflector.getAllAndOverride<boolean | undefined>(REQUIRE_CURRENT_TERMS, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required) return true;
    const auth = context.switchToHttp().getRequest<RequestWithAuth>().authUser;
    if (!auth) return true;
    const pending = await pendingConsents(this.databases.db(auth.market), auth.userId);
    if (pending.length > 0) {
      throw new AppException('legal.errors.reconsentRequired', HttpStatus.FORBIDDEN);
    }
    return true;
  }
}
