import {
  PHISHING_SOURCES,
  PHISHING_STATUSES,
  TAKEDOWN_STATUSES,
  type PhishingSource,
  type PhishingStatus,
  type TakedownStatus,
} from '@argus/config';
import type { FieldCode } from './penalties';

/** Şüpheli alan adı görünümleri (API `PhishingService`, ADR-0049). */
export interface PhishingItem {
  readonly id: string;
  readonly domain: string;
  /** Unicode gösterim (IDN taklidinde `domain` punycode'dur). */
  readonly display: string;
  readonly status: PhishingStatus;
  readonly sources: readonly PhishingSource[];
  readonly lookalikeOf: string | null;
  readonly addresses: readonly string[];
  readonly hasMx: boolean;
  readonly reportCount: number;
  readonly takedown: TakedownStatus;
  readonly firstSeenAt: string;
  readonly lastSeenAt: string;
}

export interface PhishingDetail extends PhishingItem {
  readonly decisionNote: string | null;
  readonly decidedAt: string | null;
  readonly takedownNote: string | null;
  readonly takedownAt: string | null;
  readonly reports: readonly {
    readonly url: string;
    readonly note: string | null;
    readonly staff: boolean;
    readonly createdAt: string;
  }[];
}

export { PHISHING_SOURCES, PHISHING_STATUSES, TAKEDOWN_STATUSES };
export type { PhishingSource, PhishingStatus, TakedownStatus };

/** API ile aynı sınırlar. */
export const DOMAIN_MIN = 4;
export const DOMAIN_MAX = 2048;
export const PHISHING_NOTE_MIN = 10;
export const TAKEDOWN_NOTE_MIN = 5;
export const PHISHING_NOTE_MAX = 2000;

type Parsed<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly fields: Readonly<Record<string, FieldCode>> };

const text = (form: FormData, name: string) => String(form.get(name) ?? '').trim();
const length = (value: string, min: number, max: number): FieldCode | null =>
  value.length < min ? 'too_small' : value.length > max ? 'too_big' : null;

/** Adres parametresindeki durum; geçersizse bekleyenler. */
export function statusOf(value: unknown): PhishingStatus {
  return PHISHING_STATUSES.find((s) => s === value) ?? 'NEW';
}

export interface AddDomainInput {
  readonly domain: string;
  readonly note: string;
  readonly confirm: boolean;
}

export function parseAddDomain(form: FormData): Parsed<AddDomainInput> {
  const fields: Record<string, FieldCode> = {};
  const domain = text(form, 'domain');
  const domainError = length(domain, DOMAIN_MIN, DOMAIN_MAX);
  if (domainError) fields.domain = domainError;
  const note = text(form, 'note');
  const noteError = length(note, PHISHING_NOTE_MIN, PHISHING_NOTE_MAX);
  if (noteError) fields.note = noteError;
  if (Object.keys(fields).length > 0) return { ok: false, fields };
  return { ok: true, value: { domain, note, confirm: form.get('confirm') === 'on' } };
}

export interface DecisionInput {
  readonly decision: 'CONFIRMED' | 'DISMISSED';
  readonly note: string;
}

export function parseDecision(form: FormData): Parsed<DecisionInput> {
  const fields: Record<string, FieldCode> = {};
  const raw = text(form, 'decision');
  const decision = raw === 'CONFIRMED' || raw === 'DISMISSED' ? raw : null;
  if (!decision) fields.decision = 'invalid_type';
  const note = text(form, 'note');
  const noteError = length(note, PHISHING_NOTE_MIN, PHISHING_NOTE_MAX);
  if (noteError) fields.note = noteError;
  if (!decision || Object.keys(fields).length > 0) return { ok: false, fields };
  return { ok: true, value: { decision, note } };
}

export interface TakedownInput {
  readonly status: 'REQUESTED' | 'DONE';
  readonly note: string;
}

export function parseTakedown(form: FormData): Parsed<TakedownInput> {
  const fields: Record<string, FieldCode> = {};
  const raw = text(form, 'status');
  const status = raw === 'REQUESTED' || raw === 'DONE' ? raw : null;
  if (!status) fields.status = 'invalid_type';
  const note = text(form, 'note');
  const noteError = length(note, TAKEDOWN_NOTE_MIN, PHISHING_NOTE_MAX);
  if (noteError) fields.note = noteError;
  if (!status || Object.keys(fields).length > 0) return { ok: false, fields };
  return { ok: true, value: { status, note } };
}
