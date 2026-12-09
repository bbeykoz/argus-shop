import { getMarketConfig } from '@argus/config';
import type { Market } from '@argus/types';
import { Injectable, Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import type { ReconciliationIssueKind } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { localDate, startOfLocalDay } from '../orders/deadlines.js';
import { PaymentProviders, type SettlementRecord } from './payment.provider.js';
import { localSettlementRecords } from './settlement-records.js';

export interface ReconciliationResult {
  readonly day: string;
  readonly checked: number;
  readonly issues: number;
}

const keyOf = (r: SettlementRecord) => `${r.entity}:${r.reference}`;

/**
 * Günlük mutabakat (ADR-0034): bir önceki yerel günün kuruluş raporu platform kayıtlarıyla
 * karşılaştırılır. Fark kayıt altına alınır, loglanır ve Sentry'ye gider; elle incelenir.
 * Aynı gün yeniden çalışırsa çözülmemiş farklar yeniden hesaplanır.
 */
@Injectable()
export class ReconciliationService {
  private readonly logger = new Logger(ReconciliationService.name);

  constructor(
    private readonly databases: DatabaseRouter,
    private readonly providers: PaymentProviders,
  ) {}

  /** `now` anından bir önceki yerel günü karşılaştırır. */
  async run(market: Market, now = new Date()): Promise<ReconciliationResult> {
    const { timeZone } = getMarketConfig(market);
    const to = startOfLocalDay(now, timeZone);
    const from = startOfLocalDay(new Date(to.getTime() - 1), timeZone);
    const day = localDate(from, timeZone);
    const db = this.databases.db(market);

    const [expected, actual] = await Promise.all([
      localSettlementRecords(db, from, to),
      this.providers.for(market).settlementReport({ market, from, to }),
    ]);
    const ours = new Map(expected.map((r) => [keyOf(r), r]));
    const theirs = new Map(actual.map((r) => [keyOf(r), r]));
    const issues: {
      kind: ReconciliationIssueKind;
      record: SettlementRecord;
      expected: number | null;
      actual: number | null;
    }[] = [];
    for (const [key, record] of ours) {
      const other = theirs.get(key);
      if (!other) {
        issues.push({
          kind: 'MISSING_AT_PROVIDER',
          record,
          expected: record.amountMinor,
          actual: null,
        });
      } else if (other.amountMinor !== record.amountMinor || other.currency !== record.currency) {
        issues.push({
          kind: 'AMOUNT_MISMATCH',
          record,
          expected: record.amountMinor,
          actual: other.amountMinor,
        });
      }
    }
    for (const [key, record] of theirs) {
      if (!ours.has(key)) {
        issues.push({
          kind: 'MISSING_LOCALLY',
          record,
          expected: null,
          actual: record.amountMinor,
        });
      }
    }

    const dayValue = new Date(`${day}T00:00:00Z`);
    const run = await db.reconciliationRun.upsert({
      where: { day: dayValue },
      create: { day: dayValue },
      update: { startedAt: new Date(), finishedAt: null },
    });
    await db.reconciliationIssue.deleteMany({ where: { runId: run.id, resolvedAt: null } });
    for (const issue of issues) {
      await db.reconciliationIssue.upsert({
        where: {
          runId_entity_reference: {
            runId: run.id,
            entity: issue.record.entity,
            reference: issue.record.reference,
          },
        },
        create: {
          runId: run.id,
          kind: issue.kind,
          entity: issue.record.entity,
          reference: issue.record.reference.slice(0, 120),
          expectedMinor: issue.expected === null ? null : BigInt(issue.expected),
          actualMinor: issue.actual === null ? null : BigInt(issue.actual),
          currency: issue.record.currency,
        },
        update: {},
      });
    }
    const checked = new Set([...ours.keys(), ...theirs.keys()]).size;
    await db.reconciliationRun.update({
      where: { id: run.id },
      data: { finishedAt: new Date(), checked, issueCount: issues.length },
    });
    if (issues.length > 0) {
      const message = `Mutabakat farkı (${market} ${day}): ${issues.length} kayıt`;
      this.logger.error(message);
      Sentry.captureMessage(message, 'error');
    }
    return { day, checked, issues: issues.length };
  }

  /** Çözülmemiş farklar (yönetici ekranı Faz 8). */
  async openIssues(market: Market, page: number) {
    const rows = await this.databases.db(market).reconciliationIssue.findMany({
      where: { resolvedAt: null },
      orderBy: { createdAt: 'desc' },
      skip: page * 50,
      take: 50,
    });
    const items = rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      entity: r.entity,
      reference: r.reference,
      expectedMinor: r.expectedMinor === null ? null : Number(r.expectedMinor),
      actualMinor: r.actualMinor === null ? null : Number(r.actualMinor),
      currency: r.currency,
      createdAt: r.createdAt.toISOString(),
    }));
    return { items };
  }
}
