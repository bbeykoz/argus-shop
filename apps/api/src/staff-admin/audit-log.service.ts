import { decodeId, MARKETS, type Market } from '@argus/types';
import { Injectable } from '@nestjs/common';
import { AUDIT_ACTIONS } from '../auth/auth.types.js';
import type { Prisma } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';

export const AUDIT_PAGE_SIZE = 100;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ACTIONS: readonly string[] = [...new Set(Object.values(AUDIT_ACTIONS))].sort();
/** Eylem önekleri (`kyc`, `penalty` …): filtrede bir alanın tüm eylemleri seçilebilir. */
const GROUPS: readonly string[] = [...new Set(ACTIONS.map((a) => a.split('.')[0] ?? a))].sort();

export interface AuditQuery {
  /** Tam eylem (`kyc.business_approved`) veya alan öneki (`kyc`). */
  readonly action?: string | undefined;
  readonly actor?: string | undefined;
  readonly target?: string | undefined;
  /** gg.aa.yyyy değil, ISO gün (`2026-12-11`); bitiş günü dahil. */
  readonly from?: string | undefined;
  readonly to?: string | undefined;
  readonly page: number;
}

/** Kullanıcı kimliği: UUID veya herkese açık biçim (`tr_<uuid>`); geçersizse undefined. */
function userId(value: string | undefined): string | null | undefined {
  const v = value?.trim();
  if (!v) return undefined;
  if (UUID.test(v)) return v.toLowerCase();
  return decodeId(v)?.uuid ?? null;
}

function day(value: string | undefined, end: boolean): Date | undefined {
  if (!value || !DAY.test(value)) return undefined;
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return undefined;
  if (end) date.setUTCDate(date.getUTCDate() + 1);
  return date;
}

/**
 * Denetim kaydı görüntüleyici (yalnızca ADMIN, Faz 8a, ADR-0052). IP özeti gösterilmez; işlemi
 * yapan personel başka marketin veritabanında olabilir, adı her iki marketten çözülür.
 */
@Injectable()
export class AuditLogService {
  constructor(private readonly databases: DatabaseRouter) {}

  async list(market: Market, query: AuditQuery) {
    const actorId = userId(query.actor);
    const targetId = userId(query.target);
    const action = query.action?.trim();
    // Geçersiz kimlik boş sonuç verir; filtre sessizce yok sayılmaz.
    if (actorId === null || targetId === null) {
      return { items: [], hasMore: false, actions: ACTIONS, groups: GROUPS };
    }
    const from = day(query.from, false);
    const to = day(query.to, true);
    const where: Prisma.AuditLogWhereInput = {
      ...(action && ACTIONS.includes(action) ? { action } : {}),
      ...(action && GROUPS.includes(action) ? { action: { startsWith: `${action}.` } } : {}),
      ...(actorId ? { actorId } : {}),
      ...(targetId ? { targetId } : {}),
      ...(from || to
        ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lt: to } : {}) } }
        : {}),
    };
    const rows = await this.databases.db(market).auditLog.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: query.page * AUDIT_PAGE_SIZE,
      take: AUDIT_PAGE_SIZE + 1,
      select: {
        id: true,
        action: true,
        actorId: true,
        targetId: true,
        userAgent: true,
        metadata: true,
        createdAt: true,
      },
    });
    const page = rows.slice(0, AUDIT_PAGE_SIZE);
    const names = await this.names(page.flatMap((r) => (r.actorId ? [r.actorId] : [])));
    return {
      items: page.map((r) => ({
        id: r.id,
        action: r.action,
        actorId: r.actorId,
        actorName: r.actorId ? (names.get(r.actorId) ?? null) : null,
        targetId: r.targetId,
        userAgent: r.userAgent,
        metadata: r.metadata ?? null,
        createdAt: r.createdAt.toISOString(),
      })),
      hasMore: rows.length > AUDIT_PAGE_SIZE,
      actions: ACTIONS,
      groups: GROUPS,
    };
  }

  private async names(ids: readonly string[]): Promise<Map<string, string>> {
    const unique = [...new Set(ids)];
    const names = new Map<string, string>();
    if (unique.length === 0) return names;
    for (const market of MARKETS) {
      const profiles = await this.databases.db(market).profile.findMany({
        where: { userId: { in: unique.filter((id) => !names.has(id)) } },
        select: { userId: true, displayName: true },
      });
      for (const p of profiles) names.set(p.userId, p.displayName);
    }
    return names;
  }
}
