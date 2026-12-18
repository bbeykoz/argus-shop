import {
  DSA_NOTICE_REASONS,
  PENALTY_LEVELS,
  PENALTY_REASONS,
  type DsaNoticeReason,
  type PenaltyLevel,
  type PenaltyReason,
} from '@argus/config';

/** Yaptırım, itiraz ve DSA bildirimi görünümleri (API `PenaltiesService`, `DsaService`; ADR-0048). */
export type AppealStatus = 'PENDING' | 'UPHELD' | 'REVOKED';
export type UserStatus =
  'ACTIVE' | 'RESTRICTED' | 'SUSPENDED' | 'BANNED' | 'PENDING_DELETION' | 'DELETED';

export interface PenaltyItem {
  readonly id: string;
  readonly level: PenaltyLevel;
  readonly reason: PenaltyReason;
  readonly statement: string | null;
  readonly source: 'MODERATOR' | 'AUTOMATED';
  readonly listingId: string | null;
  readonly startsAt: string;
  readonly endsAt: string | null;
  readonly active: boolean;
  readonly issuedById: string | null;
  readonly revokedAt: string | null;
  readonly revokeNote: string | null;
  readonly createdAt: string;
  readonly appeal: {
    readonly id: string;
    readonly status: AppealStatus;
    readonly statement: string;
    readonly decisionNote: string | null;
    readonly createdAt: string;
    readonly decidedAt: string | null;
  } | null;
}

export interface PenaltyHistory {
  readonly user: {
    readonly id: string;
    readonly displayName: string | null;
    readonly status: UserStatus;
    readonly until: string | null;
    readonly createdAt: string;
  };
  readonly suggested: PenaltyLevel;
  readonly defaultDays: { readonly RESTRICTION: number; readonly SUSPENSION: number };
  readonly maxDays: number;
  readonly items: readonly PenaltyItem[];
}

export interface AppealQueueItem {
  readonly id: string;
  readonly userId: string;
  readonly level: PenaltyLevel;
  readonly reason: PenaltyReason;
  readonly automated: boolean;
  readonly penaltyCreatedAt: string;
  readonly createdAt: string;
}

export interface AppealDetail {
  readonly id: string;
  readonly userId: string;
  readonly status: AppealStatus;
  readonly statement: string;
  readonly decisionNote: string | null;
  readonly createdAt: string;
  readonly decidedAt: string | null;
  readonly penalty: PenaltyItem;
  readonly canDecide: boolean;
}

export interface DsaQueueItem {
  readonly id: string;
  readonly reference: string;
  readonly reason: DsaNoticeReason;
  readonly listing: {
    readonly id: string;
    readonly title: string | null;
    readonly status: string | null;
  };
  readonly verifiedAt: string | null;
}

export interface DsaDetail {
  readonly id: string;
  readonly reference: string;
  readonly reason: DsaNoticeReason;
  readonly explanation: string;
  readonly reporterName: string | null;
  readonly locale: string;
  readonly status: 'OPEN' | 'RESOLVED';
  readonly decision: 'CONTENT_REMOVED' | 'NO_ACTION' | null;
  readonly decisionNote: string | null;
  readonly decidedAt: string | null;
  readonly verifiedAt: string | null;
  readonly createdAt: string;
  readonly listing: {
    readonly id: string;
    readonly title: string;
    readonly status: string;
    readonly sellerId: string;
  } | null;
  readonly relatedNotices: number;
  /** Kararla verilen yaptırım (ADR-0065). */
  readonly penalty: {
    readonly id: string;
    readonly userId: string;
    readonly level: PenaltyLevel;
    readonly reason: PenaltyReason;
    readonly revokedAt: string | null;
  } | null;
}

export interface Paged<T> {
  readonly items: readonly T[];
  readonly hasMore: boolean;
}

export { DSA_NOTICE_REASONS, PENALTY_LEVELS, PENALTY_REASONS };
export type { DsaNoticeReason, PenaltyLevel, PenaltyReason };

/** API ile aynı sınırlar. */
export const STATEMENT_MIN = 20;
export const STATEMENT_MAX = 2000;
export const NOTE_MIN = 20;
export const NOTE_MAX = 1000;
export const REVOKE_NOTE_MIN = 10;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: string) => UUID.test(value);

export type FieldCode = 'too_small' | 'too_big' | 'invalid_type';
type Parsed<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly fields: Readonly<Record<string, FieldCode>> };

const text = (form: FormData, name: string) => String(form.get(name) ?? '').trim();
const length = (value: string, min: number, max: number): FieldCode | null =>
  value.length < min ? 'too_small' : value.length > max ? 'too_big' : null;

export const isTimed = (level: PenaltyLevel) => level === 'RESTRICTION' || level === 'SUSPENSION';

export interface PenaltyInput {
  readonly level: PenaltyLevel;
  readonly reason: PenaltyReason;
  readonly statement: string;
  readonly days?: number;
  readonly listingId?: string;
}

/** Yaptırım formu: süre yalnızca süreli seviyede ve en çok market sınırı kadar. */
export function parsePenaltyForm(form: FormData, maxDays: number): Parsed<PenaltyInput> {
  const fields: Record<string, FieldCode> = {};
  const level = PENALTY_LEVELS.find((l) => l === text(form, 'level'));
  const reason = PENALTY_REASONS.find((r) => r === text(form, 'reason'));
  if (!level) fields.level = 'invalid_type';
  if (!reason) fields.reason = 'invalid_type';
  const statement = text(form, 'statement');
  const statementError = length(statement, STATEMENT_MIN, STATEMENT_MAX);
  if (statementError) fields.statement = statementError;
  const rawDays = text(form, 'days');
  let days: number | undefined;
  if (level && isTimed(level) && rawDays) {
    days = Number(rawDays);
    if (!Number.isInteger(days) || days < 1) fields.days = 'too_small';
    else if (days > maxDays) fields.days = 'too_big';
  }
  const listingId = text(form, 'listingId');
  if (listingId && !isUuid(listingId)) fields.listingId = 'invalid_type';
  if (Object.keys(fields).length > 0 || !level || !reason) return { ok: false, fields };
  return {
    ok: true,
    value: {
      level,
      reason,
      statement,
      ...(days === undefined ? {} : { days }),
      ...(listingId ? { listingId } : {}),
    },
  };
}

export function parseAppealDecision(
  form: FormData,
): Parsed<{ readonly outcome: 'UPHELD' | 'REVOKED'; readonly note: string }> {
  const fields: Record<string, FieldCode> = {};
  const raw = text(form, 'outcome');
  const outcome = raw === 'UPHELD' || raw === 'REVOKED' ? raw : null;
  if (!outcome) fields.outcome = 'invalid_type';
  const note = text(form, 'note');
  const noteError = length(note, NOTE_MIN, NOTE_MAX);
  if (noteError) fields.note = noteError;
  if (!outcome || Object.keys(fields).length > 0) return { ok: false, fields };
  return { ok: true, value: { outcome, note } };
}

export function parseRevokeNote(form: FormData): Parsed<string> {
  const note = text(form, 'note');
  const error = length(note, REVOKE_NOTE_MIN, NOTE_MAX);
  return error ? { ok: false, fields: { note: error } } : { ok: true, value: note };
}

export const REJECT_CODES = [
  'PROHIBITED_ITEM',
  'CONTACT_INFO',
  'MISLEADING',
  'WRONG_CATEGORY',
  'DUPLICATE',
  'PHOTO_POLICY',
  'PRICE',
  'FRAUD',
  'OTHER',
] as const;
export type RejectCode = (typeof REJECT_CODES)[number];

export const DSA_DECISIONS = ['CONTENT_REMOVED', 'NO_ACTION'] as const;

export interface DsaResolveInput {
  readonly decision: 'CONTENT_REMOVED' | 'NO_ACTION';
  readonly note: string;
  readonly rejectCode?: RejectCode;
  /** Satıcıya aynı kararda yaptırım (ADR-0065); yalnızca içerik kaldırmada. */
  readonly penalty?: Omit<PenaltyInput, 'listingId'>;
}

/** DSA formundaki yaptırım alanları `penalty.` önekli: API alan hataları aynı adlarla gelir. */
export const DSA_PENALTY_FIELDS = ['level', 'reason', 'days', 'statement'] as const;

/**
 * DSA kararı: içerik kaldırılacaksa ilanın ret kodu zorunlu; gerekçe bildirene gider. "Yaptırım da
 * uygula" işaretliyse yaptırım alanları yaptırım formuyla aynı kurallarla denetlenir.
 */
export function parseDsaResolve(form: FormData, maxDays: number): Parsed<DsaResolveInput> {
  const fields: Record<string, FieldCode> = {};
  const raw = text(form, 'decision');
  const decision = raw === 'CONTENT_REMOVED' || raw === 'NO_ACTION' ? raw : null;
  if (!decision) fields.decision = 'invalid_type';
  const note = text(form, 'note');
  const noteError = length(note, NOTE_MIN, STATEMENT_MAX);
  if (noteError) fields.note = noteError;
  const rejectCode = REJECT_CODES.find((c) => c === text(form, 'rejectCode'));
  if (decision === 'CONTENT_REMOVED' && !rejectCode) fields.rejectCode = 'invalid_type';
  let penalty: DsaResolveInput['penalty'];
  if (decision === 'CONTENT_REMOVED' && form.get('withPenalty') === 'on') {
    const inner = new FormData();
    for (const name of DSA_PENALTY_FIELDS) inner.set(name, text(form, `penalty.${name}`));
    const parsed = parsePenaltyForm(inner, maxDays);
    if (parsed.ok) penalty = parsed.value;
    else {
      for (const [name, code] of Object.entries(parsed.fields)) fields[`penalty.${name}`] = code;
    }
  }
  if (!decision || Object.keys(fields).length > 0) return { ok: false, fields };
  return {
    ok: true,
    value: {
      decision,
      note,
      ...(decision === 'CONTENT_REMOVED' && rejectCode ? { rejectCode } : {}),
      ...(penalty ? { penalty } : {}),
    },
  };
}

/** Sayfa numarası (adres parametresi). */
export function pageOf(value: unknown): number {
  const number = typeof value === 'string' ? Number(value) : 0;
  return Number.isInteger(number) && number >= 0 && number < 1000 ? number : 0;
}
