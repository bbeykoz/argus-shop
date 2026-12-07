import type { Locale, Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuditAction, type AuthUser } from '../auth/auth.types.js';
import { UUID } from '../catalog/catalog.service.js';
import { stableId } from '../catalog/seed/stable-id.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import type { Prisma } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import {
  MIN_FIRST_WORD,
  compileRules,
  foldRule,
  scanFields,
  type ModerationAction,
  type ModerationReason,
  type RuleRow,
  type RuleSet,
} from './scanner.js';
import { SEED_RULES, type SeedRule } from './seed/rules.js';

/** Kurallar çok sık okunur, seyrek değişir: süreç içi önbellek (çok süreçte en geç bu kadar). */
const CACHE_TTL_MS = 60_000;
const PAGE_SIZE = 50;

export interface RuleInput {
  readonly term: string;
  readonly locale: Locale | null;
  readonly wholeWord: boolean;
  readonly action: ModerationAction;
  readonly reason: ModerationReason;
}

export interface RuleFilter {
  readonly q?: string | undefined;
  readonly reason?: ModerationReason | undefined;
  readonly action?: ModerationAction | undefined;
  readonly active?: boolean | undefined;
  readonly cursor?: string | undefined;
}

type RuleRecord = RuleRow & {
  readonly folded: string;
  readonly active: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};

const notFound = () => new AppException('moderation.errors.ruleNotFound', HttpStatus.NOT_FOUND);
const exists = () =>
  new AppException('moderation.errors.ruleExists', HttpStatus.CONFLICT, {
    fields: [{ field: 'term', code: 'duplicate' }],
  });

/**
 * Yasaklı/şüpheli içerik kuralları (ADR-0014): market bazlı liste, yönetim (ADMIN) ve derlenmiş
 * kural kümesi. İlan, fotoğraf yazısı ve (Faz 4) mesaj taraması bu kümeyi kullanır.
 */
@Injectable()
export class ModerationRulesService {
  private readonly cache = new Map<Market, { at: number; set: RuleSet }>();

  constructor(
    private readonly databases: DatabaseRouter,
    private readonly audit: AuditService,
  ) {}

  async ruleSet(market: Market): Promise<RuleSet> {
    const cached = this.cache.get(market);
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.set;
    const rows = (await this.databases
      .db(market)
      .moderationRule.findMany({ where: { active: true } })) as RuleRow[];
    const set = compileRules(rows);
    this.cache.set(market, { at: Date.now(), set });
    return set;
  }

  invalidate(market: Market): void {
    this.cache.delete(market);
  }

  // --- Yönetim -----------------------------------------------------------------------------

  async list(market: Market, filter: RuleFilter) {
    const q = filter.q?.trim();
    const rows = (await this.databases.db(market).moderationRule.findMany({
      where: {
        ...(filter.reason ? { reason: filter.reason } : {}),
        ...(filter.action ? { action: filter.action } : {}),
        ...(filter.active !== undefined ? { active: filter.active } : {}),
        // Katlanmış biçimde aranır: "şarap", "SARAP" ve "sarap" aynı kuralı bulur.
        ...(q ? { folded: { contains: foldRule(q, null) } } : {}),
      },
      orderBy: [{ reason: 'asc' }, { folded: 'asc' }, { id: 'asc' }],
      take: PAGE_SIZE + 1,
      ...(filter.cursor && UUID.test(filter.cursor)
        ? { cursor: { id: filter.cursor }, skip: 1 }
        : {}),
    })) as RuleRecord[];
    const items = rows.slice(0, PAGE_SIZE);
    return {
      items: items.map((r) => ({
        id: r.id,
        term: r.term,
        locale: r.locale,
        wholeWord: r.wholeWord,
        action: r.action,
        reason: r.reason,
        active: r.active,
        updatedAt: r.updatedAt.toISOString(),
      })),
      nextCursor: rows.length > PAGE_SIZE ? (items.at(-1)?.id ?? null) : null,
    };
  }

  async create(market: Market, input: RuleInput, actor: AuthUser, meta: RequestMeta) {
    const folded = this.fold(input.term, input.locale);
    const db = this.databases.db(market);
    if (await db.moderationRule.findUnique({ where: { folded } })) throw exists();
    const id = await db.$transaction(async (tx) => {
      const row = await tx.moderationRule.create({
        data: { ...input, term: input.term.trim(), folded },
      });
      await this.record(tx, market, AUDIT_ACTIONS.moderationRuleCreated, actor, meta, row.id, {
        ...input,
      });
      return row.id;
    });
    this.invalidate(market);
    return { id };
  }

  async update(
    market: Market,
    id: string,
    input: Partial<RuleInput> & { readonly active?: boolean | undefined },
    actor: AuthUser,
    meta: RequestMeta,
  ) {
    const db = this.databases.db(market);
    const current = await this.byId(market, id);
    const data: Prisma.ModerationRuleUpdateInput = {};
    if (input.term !== undefined || input.locale !== undefined) {
      const term = input.term ?? current.term;
      const locale = input.locale === undefined ? current.locale : input.locale;
      const folded = this.fold(term, locale);
      const other = await db.moderationRule.findUnique({ where: { folded } });
      if (other && other.id !== id) throw exists();
      Object.assign(data, { term: term.trim(), locale, folded });
    }
    for (const key of ['wholeWord', 'action', 'reason', 'active'] as const) {
      if (input[key] !== undefined) Object.assign(data, { [key]: input[key] });
    }
    await db.$transaction(async (tx) => {
      await tx.moderationRule.update({ where: { id }, data });
      await this.record(tx, market, AUDIT_ACTIONS.moderationRuleUpdated, actor, meta, id, {
        ...input,
      });
    });
    this.invalidate(market);
  }

  async remove(market: Market, id: string, actor: AuthUser, meta: RequestMeta) {
    const current = await this.byId(market, id);
    await this.databases.db(market).$transaction(async (tx) => {
      await tx.moderationRule.delete({ where: { id } });
      await this.record(tx, market, AUDIT_ACTIONS.moderationRuleDeleted, actor, meta, id, {
        term: current.term,
        reason: current.reason,
      });
    });
    this.invalidate(market);
  }

  /** Yönetim ekranında kuralları denemek için: metin hiçbir yere kaydedilmez. */
  async test(market: Market, text: string, locale: Locale) {
    const result = scanFields([{ field: 'text', text }], locale, await this.ruleSet(market));
    return {
      contacts: [...new Set(result.contacts.map((c) => c.kind))],
      terms: result.terms.map((t) => ({
        ruleId: t.ruleId,
        action: t.action,
        reason: t.reason,
        excerpt: t.excerpt,
      })),
    };
  }

  /**
   * Başlangıç listesini ekler (CLI `seed`). Yalnızca eksik kurallar eklenir; yönetimde
   * değiştirilen veya kapatılan kural ezilmez. Kimlik katlanmış terimden üretilir.
   */
  async seed(market: Market, rules: readonly SeedRule[] = SEED_RULES): Promise<number> {
    let created = 0;
    await this.databases.db(market).$transaction(
      async (tx) => {
        for (const rule of rules) {
          if (rule.markets && !rule.markets.includes(market)) continue;
          const folded = foldRule(rule.term, rule.locale);
          if (await tx.moderationRule.findUnique({ where: { folded } })) continue;
          await tx.moderationRule.create({
            data: {
              id: stableId(`moderation-rule:${folded}`),
              term: rule.term,
              folded,
              locale: rule.locale,
              wholeWord: rule.wholeWord ?? false,
              action: rule.action,
              reason: rule.reason,
            },
          });
          created += 1;
        }
        if (created > 0) {
          await this.audit.record(tx, market, {
            action: AUDIT_ACTIONS.moderationRulesSeeded,
            metadata: { created },
          });
        }
      },
      { timeout: 60_000 },
    );
    this.invalidate(market);
    return created;
  }

  // --- Yardımcılar --------------------------------------------------------------------------

  private fold(term: string, locale: Locale | null): string {
    const folded = foldRule(term, locale);
    if ((folded.split(' ')[0] ?? '').length < MIN_FIRST_WORD) {
      throw new AppException('moderation.errors.termTooShort', HttpStatus.BAD_REQUEST, {
        fields: [{ field: 'term', code: 'too_small' }],
      });
    }
    return folded;
  }

  private async byId(market: Market, id: string): Promise<RuleRecord> {
    const row = UUID.test(id)
      ? await this.databases.db(market).moderationRule.findUnique({ where: { id } })
      : null;
    if (!row) throw notFound();
    return row as RuleRecord;
  }

  private async record(
    tx: Prisma.TransactionClient,
    market: Market,
    action: AuditAction,
    actor: AuthUser,
    meta: RequestMeta,
    targetId: string,
    metadata: Record<string, unknown>,
  ) {
    await this.audit.record(tx, market, {
      action,
      actorId: actor.userId,
      targetId,
      meta,
      metadata: {
        ...metadata,
        ...(actor.market !== market ? { actorMarket: actor.market } : {}),
      } as Prisma.InputJsonObject,
    });
  }
}
