import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  Logger,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { decodeId } from '@argus/types';
import { from, mergeMap, type Observable } from 'rxjs';
import type { RequestWithAuth } from '../auth/auth.types.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { DELEGABLE, type DelegableMeta } from './store-delegation.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Kaydın kimliği: ham UUID (ilan) veya genel kimlik (sohbet, teklif). */
export function targetOf(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  if (UUID.test(value)) return value.toLowerCase();
  return decodeId(value)?.uuid ?? null;
}

/**
 * Mağaza etkinlik kaydı (ADR-0058): çalışanın mağaza adına başarıyla yaptığı her yazma işlemi
 * (`@Delegable('<işlem>')`) kim, ne ve hangi kayıt olarak yazılır. Kayıt uç adresindeki
 * `:id`'den, yoksa yanıttaki `id`'den. Kayıt yazılamazsa istek bozulmaz, hata günlüğe düşer.
 */
@Injectable()
export class StoreActivityInterceptor implements NestInterceptor {
  private readonly logger = new Logger(StoreActivityInterceptor.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly databases: DatabaseRouter,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const request = context
      .switchToHttp()
      .getRequest<RequestWithAuth & { params?: Record<string, string> }>();
    const auth = request.authUser;
    const meta = this.reflector.get<DelegableMeta | undefined>(DELEGABLE, context.getHandler());
    if (!auth?.actorId || !meta?.action) return next.handle();
    const { action } = meta;
    const actorId = auth.actorId;
    return next.handle().pipe(
      mergeMap((body: unknown) =>
        from(
          this.databases
            .db(auth.market)
            .storeActivity.create({
              data: {
                ownerId: auth.userId,
                actorId,
                action,
                targetId:
                  targetOf(request.params?.id) ?? targetOf((body as { id?: unknown } | null)?.id),
              },
            })
            .catch((error: unknown) =>
              this.logger.error(`Mağaza etkinliği yazılamadı: ${String(error)}`),
            )
            .then(() => body),
        ),
      ),
    );
  }
}
