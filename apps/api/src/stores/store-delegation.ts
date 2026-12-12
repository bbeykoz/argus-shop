import { decodeId, encodeId } from '@argus/types';
import {
  type CanActivate,
  type ExecutionContext,
  HttpStatus,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthUser, RequestWithAuth } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { hasSeat } from './store-members.service.js';

export const DELEGABLE = 'argus:delegable';
/** Mağaza sahibinin genel kimliği: çalışan istek bu mağaza adına işlenir. */
export const ACT_AS_HEADER = 'x-act-as';

export interface DelegableMeta {
  /** Mağaza etkinlik kaydındaki işlem adı; yalnızca okuyan uçta yok (kaydedilmez). */
  readonly action?: string;
}

/**
 * Çalışanın mağaza adına kullanabildiği uç (ADR-0058): ilan ve mesaj. İşaretsiz her uç (sipariş,
 * cüzdan, abonelik, mağaza ayarı...) temsilde 403 verir; unutulan uç kapalı kalır.
 */
export const Delegable = (action?: string) =>
  SetMetadata(DELEGABLE, { action } satisfies DelegableMeta);

const forbidden = (key: 'storeActionNotAllowed' | 'storeMemberInvalid') =>
  new AppException(`profile.errors.${key}`, HttpStatus.FORBIDDEN);

/**
 * Mağaza adına işlem (Faz 8f, ADR-0058). `X-Act-As` başlığı yoksa hiçbir şey yapmaz. Varsa uç
 * `@Delegable()` olmalı; çalışan mağazanın üyesi ve koltuğu içinde, kendi hesabı etkin, mağaza
 * sahibinin aboneliği etkin olmalı. Geçerse istek sahibin kimliğiyle sürer (`userId` sahip,
 * `actorId` çalışan); sonraki hesap durumu ve KYC denetimleri sahibe uygulanır. Kimlik
 * doğrulamadan hemen sonra çalışır.
 */
@Injectable()
export class StoreDelegationGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly databases: DatabaseRouter,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const request = context
      .switchToHttp()
      .getRequest<RequestWithAuth & { headers: Record<string, string | string[] | undefined> }>();
    const header = request.headers[ACT_AS_HEADER];
    const auth = request.authUser;
    if (header === undefined || !auth) return true;
    const meta = this.reflector.getAllAndOverride<DelegableMeta | undefined>(DELEGABLE, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!meta || auth.actorId) throw forbidden('storeActionNotAllowed');
    request.authUser = await this.resolve(auth, header);
    return true;
  }

  /** Temsil kimliği; çalışan mağaza adına işlem yapamıyorsa 403. */
  async resolve(auth: AuthUser, header: unknown, now = new Date()): Promise<AuthUser> {
    const decoded = typeof header === 'string' ? decodeId(header) : undefined;
    if (!decoded || decoded.market !== auth.market || decoded.uuid === auth.userId) {
      throw forbidden('storeMemberInvalid');
    }
    const ownerId = decoded.uuid;
    const db = this.databases.db(auth.market);
    const [member, users] = await Promise.all([
      db.storeMember.findUnique({ where: { ownerId_userId: { ownerId, userId: auth.userId } } }),
      db.user.findMany({
        where: { id: { in: [ownerId, auth.userId] } },
        select: { id: true, status: true },
      }),
    ]);
    const owner = users.find((u) => u.id === ownerId);
    const employee = users.find((u) => u.id === auth.userId);
    if (!member || !owner || employee?.status !== 'ACTIVE') throw forbidden('storeMemberInvalid');
    if (owner.status === 'PENDING_DELETION' || owner.status === 'DELETED') {
      throw forbidden('storeMemberInvalid');
    }
    // Koltuk sahibin etkin planlarından; abonelik bitince koltuk da kalmaz.
    if (!(await hasSeat(db, auth.market, member, now))) throw forbidden('storeMemberInvalid');
    return {
      userId: ownerId,
      publicId: encodeId(auth.market, ownerId),
      market: auth.market,
      sessionId: auth.sessionId,
      actorId: auth.userId,
    };
  }
}
