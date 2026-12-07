import type { Market } from '@argus/types';
import { Injectable } from '@nestjs/common';
import type { AuditAction } from '../auth/auth.types.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { Database } from '../infra/database-router.js';

export interface AuditEntry {
  readonly action: AuditAction;
  readonly actorId?: string | undefined;
  readonly targetId?: string | undefined;
  readonly meta?: RequestMeta | undefined;
  /** Kişisel veri içermemeli (e-posta, telefon, token yazılmaz). */
  readonly metadata?: Prisma.InputJsonObject | undefined;
}

type AuditWriter = Pick<Database, 'auditLog'> | Prisma.TransactionClient;

/**
 * Güvenlik olaylarının denetim kaydı (CLAUDE.md 1.4; 5651 log saklama). Ham IP saklanmaz,
 * marketin anahtarıyla HMAC özeti saklanır. Kayıt, işlemle aynı transaction içinde yazılabilir.
 */
@Injectable()
export class AuditService {
  constructor(private readonly pii: PiiCrypto) {}

  async record(db: AuditWriter, market: Market, entry: AuditEntry): Promise<void> {
    await db.auditLog.create({
      data: {
        action: entry.action,
        actorId: entry.actorId ?? null,
        targetId: entry.targetId ?? null,
        ipHash: entry.meta ? this.pii.hash(market, 'ip', entry.meta.ip) : null,
        userAgent: entry.meta?.userAgent ?? null,
        ...(entry.metadata ? { metadata: entry.metadata } : {}),
      },
    });
  }
}
