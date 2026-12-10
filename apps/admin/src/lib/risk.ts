import { decodeId, type Market } from '@argus/types';
import type { MoneyView } from './moderation';

/** Dolandırıcılık incelemesi (API `RiskReviewService` görünümü, ADR-0047). */
export type RiskView = 'open' | 'reviewed';
export const RISK_VIEWS: readonly RiskView[] = ['open', 'reviewed'];
export type RiskAction = 'approve' | 'reject';

export interface RiskSummary {
  readonly id: string;
  readonly status: string;
  readonly fulfillment: string;
  readonly listingTitle: string;
  readonly total: MoneyView;
  readonly score: number | null;
  readonly heldAt: string | null;
  readonly overdue: boolean;
  readonly payoutWaiting: boolean;
  readonly disputeOpen: boolean;
  readonly review: {
    readonly outcome: 'APPROVED' | 'REJECTED';
    readonly note: string | null;
    readonly at: string;
  } | null;
  readonly actions: readonly RiskAction[];
}

export interface RiskSignal {
  readonly code: string;
  readonly weight: number;
  readonly value?: number;
}

export interface RiskParty {
  readonly accountAgeDays: number | null;
  readonly kycLevel: number | null;
  readonly completedOrders: number;
  readonly refundedOrders: number;
}

export interface RiskDetail extends RiskSummary {
  readonly signals: readonly RiskSignal[];
  readonly reviewScore: number;
  readonly order: {
    readonly listing: { readonly id: string; readonly title: string };
    readonly amounts: {
      readonly item: MoneyView;
      readonly shipping: MoneyView;
      readonly buyerTotal: MoneyView;
      readonly sellerNet: MoneyView;
    };
    readonly paidAt: string | null;
    readonly completedAt: string | null;
  };
  readonly buyer: RiskParty;
  readonly seller: RiskParty;
}

export function riskView(value: unknown): RiskView {
  return RISK_VIEWS.find((v) => v === value) ?? 'open';
}

/** Adresteki sipariş kimliği bu markete mi ait. */
export function isRiskOrderOf(id: string, market: Market): boolean {
  return decodeId(id)?.market === market;
}

export const REJECT_NOTE_MIN = 20;
export const NOTE_MAX = 1000;

/** Not: onayda isteğe bağlı, retde en az 20 karakter (API ile aynı sınır). */
export function parseRiskNote(
  form: FormData,
  required: boolean,
):
  | { readonly ok: true; readonly note: string }
  | { readonly ok: false; readonly code: 'too_small' | 'too_big' } {
  const note = String(form.get('note') ?? '').trim();
  if (note.length > NOTE_MAX) return { ok: false, code: 'too_big' };
  if (required && note.length < REJECT_NOTE_MIN) return { ok: false, code: 'too_small' };
  return { ok: true, note };
}
