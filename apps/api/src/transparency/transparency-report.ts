import { addDays, resolveRange, type DayRange } from '../finance/finance-dashboard.service.js';
import { dayStart } from '../finance-reports/report-context.js';
import {
  DsaNoticeReason,
  ListingFlagSource,
  ListingRejectCode,
  ListingReportReason,
  MessageReportReason,
  PenaltyLevel,
  PenaltyReason,
  ReviewReportReason,
} from '../generated/prisma/enums.js';
import type { Database } from '../infra/database-router.js';
import { localDate } from '../orders/deadlines.js';

const HOUR_MS = 3_600_000;

type Values<T> = T[keyof T];
export type NoticeReason = Values<typeof DsaNoticeReason>;
export type RejectCode = Values<typeof ListingRejectCode>;
export type FlagSource = Values<typeof ListingFlagSource>;
export type Level = Values<typeof PenaltyLevel>;
export type Reason = Values<typeof PenaltyReason>;

export const NOTICE_REASONS = Object.values(DsaNoticeReason);
export const REJECT_CODES = Object.values(ListingRejectCode);
/** Otomatik tespit kaynakları: kullanıcı şikâyeti (`REPORT`) dışındaki işaretler. */
export const AUTOMATED_SOURCES = Object.values(ListingFlagSource).filter((s) => s !== 'REPORT');
export const PENALTY_LEVELS = Object.values(PenaltyLevel);
export const PENALTY_REASONS = Object.values(PenaltyReason);
export const REPORT_REASONS = {
  listings: Object.values(ListingReportReason),
  messages: Object.values(MessageReportReason),
  reviews: Object.values(ReviewReportReason),
  questions: Object.values(ReviewReportReason),
  buyRequests: Object.values(ReviewReportReason),
} as const;
export type ReportKind = keyof typeof REPORT_REASONS;
export const REPORT_KINDS = Object.keys(REPORT_REASONS) as ReportKind[];

export interface Outcome {
  readonly total: number;
  readonly actioned: number;
  readonly dismissed: number;
  readonly open: number;
}

export interface NoticeOutcome {
  readonly total: number;
  readonly removed: number;
  readonly noAction: number;
  readonly open: number;
}

export interface FlagOutcome {
  total: number;
  /** İlan reddedildi: işaret doğru çıktı. */
  confirmed: number;
  /** İlan onaylandı: işaret yanlış çıktı. */
  cleared: number;
  open: number;
}

/**
 * DSA şeffaflık raporu (md. 15 ve 24, ADR-0065). Sayılar dönemde açılan kayıtların bugünkü
 * durumudur: dönemde gelen bildirimin kararı sonradan verildiyse de sayılır.
 */
export interface TransparencyReport {
  readonly from: string;
  readonly to: string;
  /** Aylık etkin alıcı ortalaması (md. 24/2): dönem günlerindeki 30 günlük tekil, giriş yapmış. */
  readonly activeRecipients: { readonly averageMonthly: number | null; readonly days: number };
  /** Giriş yapmadan yapılan yasa dışı içerik bildirimleri (md. 16), onaylananlar. */
  readonly notices: {
    readonly total: number;
    readonly byReason: Record<NoticeReason, NoticeOutcome>;
    /** Onaydan karara geçen sürenin ortancası (saat). */
    readonly medianHours: number | null;
    /** Karar verirken satıcıya yaptırım da verilenler. */
    readonly withPenalty: number;
  };
  /** Giriş yapmış kullanıcıların şikâyetleri (ilan, mesaj, yorum, soru). */
  readonly userReports: { readonly [K in ReportKind]: Record<string, Outcome> };
  /** Platformun kendi girişimiyle moderasyon (md. 15/1-c). */
  readonly ownInitiative: {
    readonly listingRejections: Record<RejectCode, number>;
    /** Otomatik araçların ilan işaretleri ve sonuçları (md. 15/1-e). */
    readonly automatedFlags: Record<string, FlagOutcome>;
    readonly reviewsHeld: number;
    readonly reviewsHidden: number;
    readonly questionsHidden: number;
    readonly buyRequestsHidden: number;
  };
  /** Hesap yaptırımları (md. 17, 23). */
  readonly penalties: {
    readonly total: number;
    readonly byLevel: Record<Level, { readonly moderator: number; readonly automated: number }>;
    readonly byReason: Record<Reason, number>;
    readonly revoked: number;
  };
  /** İç şikâyet sistemi (md. 20): yaptırım itirazları. */
  readonly appeals: {
    readonly total: number;
    readonly upheld: number;
    readonly revoked: number;
    readonly pending: number;
    readonly medianHours: number | null;
  };
}

/**
 * Rapor dönemi: verilmezse içinde bulunulan yarıyılın başından bugüne. Ters veya 366 günden uzun
 * aralık düzeltilir; gelecek gün bugüne çekilir (finans panosuyla aynı kural).
 */
export function transparencyRange(
  input: Partial<DayRange>,
  timeZone: string,
  now = new Date(),
): DayRange {
  if (input.from !== undefined || input.to !== undefined) {
    // Ters aralık önce düzeltilir, sonra gelecek gün bugüne çekilir.
    const swapped = input.from && input.to && input.from > input.to;
    return resolveRange(swapped ? { from: input.to, to: input.from } : input, timeZone, now);
  }
  const today = localDate(now, timeZone);
  const month = Number(today.slice(5, 7));
  return { from: `${today.slice(0, 4)}-${month <= 6 ? '01' : '07'}-01`, to: today };
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

/** İki an arasındaki sürelerin ortancası, tam saate yuvarlanmış. */
function medianHours(pairs: readonly { start: Date | null; end: Date | null }[]): number | null {
  const hours = pairs.flatMap(({ start, end }) =>
    start && end ? [(end.getTime() - start.getTime()) / HOUR_MS] : [],
  );
  const value = median(hours);
  return value === null ? null : Math.round(value);
}

function zeros<K extends string>(keys: readonly K[]): Record<K, number> {
  return Object.fromEntries(keys.map((key) => [key, 0])) as Record<K, number>;
}

function filled<K extends string, V>(keys: readonly K[], make: () => V): Record<K, V> {
  return Object.fromEntries(keys.map((key) => [key, make()])) as Record<K, V>;
}

/** Ret olayının gerekçesi `KOD` veya `KOD: not` biçimindedir (ListingsService.reject). */
export function rejectCodeOf(reason: string | null): RejectCode {
  const code = reason?.split(':', 1)[0]?.trim();
  return (REJECT_CODES as readonly string[]).includes(code ?? '') ? (code as RejectCode) : 'OTHER';
}

type Grouped = {
  readonly reason: string;
  readonly status: string;
  readonly _count: { _all: number };
};

function outcomes(keys: readonly string[], groups: readonly Grouped[]): Record<string, Outcome> {
  const result = filled(keys, () => ({ total: 0, actioned: 0, dismissed: 0, open: 0 }));
  for (const group of groups) {
    const row = result[group.reason] ?? result.OTHER;
    if (!row) continue;
    const count = group._count._all;
    row.total += count;
    if (group.status === 'ACTIONED') row.actioned += count;
    else if (group.status === 'DISMISSED') row.dismissed += count;
    else row.open += count;
  }
  return result;
}

/** Raporu veritabanından hesaplar (saklanmaz; her istekte yeniden). */
export async function buildTransparencyReport(
  db: Database,
  range: DayRange,
  timeZone: string,
): Promise<TransparencyReport> {
  const period = {
    gte: dayStart(range.from, timeZone),
    lt: dayStart(addDays(range.to, 1), timeZone),
  };
  const byReasonStatus = {
    by: ['reason', 'status'] as ['reason', 'status'],
    _count: { _all: true as const },
  };
  const [
    notices,
    noticePenalties,
    listingReports,
    messageReports,
    reviewReports,
    questionReports,
    buyRequestReports,
    rejections,
    flags,
    reviewsHeld,
    reviewsHidden,
    questionsHidden,
    buyRequestsHidden,
    penaltyGroups,
    reasonGroups,
    revoked,
    appeals,
    activeDays,
  ] = await Promise.all([
    db.dsaNotice.findMany({
      where: { verifiedAt: period },
      select: { reason: true, status: true, decision: true, verifiedAt: true, decidedAt: true },
    }),
    db.penalty.count({ where: { createdAt: period, dsaNoticeId: { not: null } } }),
    db.listingReport.groupBy({ ...byReasonStatus, where: { createdAt: period } }),
    db.messageReport.groupBy({ ...byReasonStatus, where: { createdAt: period } }),
    db.reviewReport.groupBy({ ...byReasonStatus, where: { createdAt: period } }),
    db.questionReport.groupBy({ ...byReasonStatus, where: { createdAt: period } }),
    db.buyRequestReport.groupBy({ ...byReasonStatus, where: { createdAt: period } }),
    db.listingEvent.findMany({
      where: { toStatus: 'REJECTED', createdAt: period },
      select: { reason: true },
    }),
    db.listingFlag.groupBy({
      by: ['source', 'resolution'],
      where: { createdAt: period, source: { not: 'REPORT' } },
      _count: { _all: true },
    }),
    db.review.count({ where: { createdAt: period, flags: { isEmpty: false } } }),
    db.review.count({ where: { status: 'HIDDEN', moderatedAt: period } }),
    db.listingQuestion.count({ where: { status: 'HIDDEN', moderatedAt: period } }),
    db.buyRequest.count({ where: { status: 'HIDDEN', moderatedAt: period } }),
    db.penalty.groupBy({
      by: ['level', 'source'],
      where: { createdAt: period },
      _count: { _all: true },
    }),
    db.penalty.groupBy({ by: ['reason'], where: { createdAt: period }, _count: { _all: true } }),
    db.penalty.count({ where: { createdAt: period, revokedAt: { not: null } } }),
    db.penaltyAppeal.findMany({
      where: { createdAt: period },
      select: { status: true, createdAt: true, decidedAt: true },
    }),
    db.analyticsActiveDay.findMany({
      where: {
        day: { gte: new Date(`${range.from}T00:00:00Z`), lte: new Date(`${range.to}T00:00:00Z`) },
      },
      select: { monthlyUsers: true },
    }),
  ]);

  const noticeReasons = filled(NOTICE_REASONS, () => ({
    total: 0,
    removed: 0,
    noAction: 0,
    open: 0,
  }));
  for (const notice of notices) {
    const row = noticeReasons[notice.reason];
    row.total += 1;
    if (notice.decision === 'CONTENT_REMOVED') row.removed += 1;
    else if (notice.decision === 'NO_ACTION') row.noAction += 1;
    else row.open += 1;
  }

  const listingRejections = zeros(REJECT_CODES);
  for (const event of rejections) listingRejections[rejectCodeOf(event.reason)] += 1;

  const automatedFlags = filled(AUTOMATED_SOURCES, () => ({
    total: 0,
    confirmed: 0,
    cleared: 0,
    open: 0,
  }));
  for (const group of flags) {
    const row = (automatedFlags as Partial<Record<string, FlagOutcome>>)[group.source];
    if (!row) continue;
    const count = group._count._all;
    row.total += count;
    if (group.resolution === 'REJECTED') row.confirmed += count;
    else if (group.resolution === 'APPROVED') row.cleared += count;
    else row.open += count;
  }

  const byLevel = filled(PENALTY_LEVELS, () => ({ moderator: 0, automated: 0 }));
  let penaltyTotal = 0;
  for (const group of penaltyGroups) {
    const count = group._count._all;
    penaltyTotal += count;
    if (group.source === 'AUTOMATED') byLevel[group.level].automated += count;
    else byLevel[group.level].moderator += count;
  }
  const byReason = zeros(PENALTY_REASONS);
  for (const group of reasonGroups) byReason[group.reason] += group._count._all;

  const monthly = activeDays.map((d) => d.monthlyUsers);
  return {
    from: range.from,
    to: range.to,
    activeRecipients: {
      averageMonthly:
        monthly.length === 0
          ? null
          : Math.round(monthly.reduce((sum, value) => sum + value, 0) / monthly.length),
      days: monthly.length,
    },
    notices: {
      total: notices.length,
      byReason: noticeReasons,
      medianHours: medianHours(notices.map((n) => ({ start: n.verifiedAt, end: n.decidedAt }))),
      withPenalty: noticePenalties,
    },
    userReports: {
      listings: outcomes(REPORT_REASONS.listings, listingReports as Grouped[]),
      messages: outcomes(REPORT_REASONS.messages, messageReports as Grouped[]),
      reviews: outcomes(REPORT_REASONS.reviews, reviewReports as Grouped[]),
      questions: outcomes(REPORT_REASONS.questions, questionReports as Grouped[]),
      buyRequests: outcomes(REPORT_REASONS.buyRequests, buyRequestReports as Grouped[]),
    },
    ownInitiative: {
      listingRejections,
      automatedFlags,
      reviewsHeld,
      reviewsHidden,
      questionsHidden,
      buyRequestsHidden,
    },
    penalties: { total: penaltyTotal, byLevel, byReason, revoked },
    appeals: {
      total: appeals.length,
      upheld: appeals.filter((a) => a.status === 'UPHELD').length,
      revoked: appeals.filter((a) => a.status === 'REVOKED').length,
      pending: appeals.filter((a) => a.status === 'PENDING').length,
      medianHours: medianHours(appeals.map((a) => ({ start: a.createdAt, end: a.decidedAt }))),
    },
  };
}
