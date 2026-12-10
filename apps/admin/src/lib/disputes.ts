import { decodeId, type Market } from '@argus/types';
import { hundredths } from './fees';
import type { ReportedMessage, MoneyView } from './moderation';
import type { ChatPage } from './mediation';

/** Hakem paneli (API `ArbitrationService` görünümü, ADR-0046). */
export type Escalation =
  'SELLER_CONTESTED' | 'RETURN_REJECTED' | 'RETURN_FAILED' | 'RETURN_LOST' | 'ACCOUNT_RECOVERED';
export type DecisionOutcome = 'FULL_REFUND' | 'PARTIAL_REFUND' | 'SELLER_FAVOR';
export type ArbitrationAction = 'claim' | 'release' | 'decide';
export type ArbitrationView = 'open' | 'mine' | 'decided';
export const ARBITRATION_VIEWS: readonly ArbitrationView[] = ['open', 'mine', 'decided'];
export const DECISION_OUTCOMES: readonly DecisionOutcome[] = [
  'FULL_REFUND',
  'PARTIAL_REFUND',
  'SELLER_FAVOR',
];

export interface ArbitrationSummary {
  readonly id: string;
  readonly listingTitle: string;
  readonly fulfillment: string;
  readonly reason: string;
  readonly escalation: Escalation | null;
  readonly status: 'IN_ARBITRATION' | 'DECIDED' | 'RESOLVED' | string;
  readonly outcome: string | null;
  readonly total: MoneyView;
  readonly escalatedAt: string | null;
  readonly appealed: boolean;
  readonly appealDeadline: string | null;
  readonly arbiter: { readonly claimed: boolean; readonly mine: boolean };
  readonly actions: readonly ArbitrationAction[];
}

export interface ArbitrationShipment {
  readonly kind: 'OUTBOUND' | 'RETURN' | 'REDELIVERY';
  readonly carrier: string;
  readonly status: string;
  readonly trackingNumber: string | null;
  readonly events: readonly {
    readonly status: string;
    readonly location: string | null;
    readonly occurredAt: string;
  }[];
}

export interface ArbitrationDetail extends ArbitrationSummary {
  readonly order: {
    readonly id: string;
    readonly status: string;
    readonly amounts: {
      readonly item: MoneyView;
      readonly shipping: MoneyView;
      readonly buyerServiceFee: MoneyView;
      readonly buyerTotal: MoneyView;
      readonly sellerCommission: MoneyView;
      readonly sellerNet: MoneyView;
    };
    readonly paidAt: string | null;
    readonly deliveredAt: string | null;
  };
  readonly description: string;
  readonly sellerStatement: string | null;
  readonly appeal: {
    readonly by: 'BUYER' | 'SELLER';
    readonly statement: string;
    readonly at: string;
  } | null;
  readonly decision: {
    readonly outcome: DecisionOutcome;
    readonly refund: MoneyView | null;
    readonly reason: string;
    readonly sendBack: boolean;
    readonly decidedAt: string;
    readonly appealDeadline: string | null;
  } | null;
  readonly evidence: readonly {
    readonly party: 'BUYER' | 'SELLER' | 'STAFF';
    readonly kind: 'IMAGE' | 'VIDEO';
    readonly url: string;
    readonly createdAt: string;
  }[];
  readonly shipments: readonly ArbitrationShipment[];
  /** İlan sohbeti; `fromMe` alıcının iletisi. */
  readonly messages: readonly ReportedMessage[];
  readonly orderChat: ChatPage | null;
  readonly limits: {
    readonly total: MoneyView;
    readonly maxRefund: MoneyView;
    readonly returnShipping: MoneyView;
    readonly sendBackShipping: MoneyView;
    readonly canSendBack: boolean;
  };
}

export function arbitrationView(value: unknown): ArbitrationView {
  return ARBITRATION_VIEWS.find((v) => v === value) ?? 'open';
}

/** Adresteki sipariş kimliği bu markete mi ait. */
export function isDisputeOf(id: string, market: Market): boolean {
  return decodeId(id)?.market === market;
}

export interface DecisionBody {
  readonly outcome: DecisionOutcome;
  readonly refundMinor?: number;
  readonly sendBack: boolean;
  readonly reason: string;
}

export type DecisionFormResult =
  | { readonly ok: true; readonly body: DecisionBody }
  | {
      readonly ok: false;
      readonly fields: Readonly<Record<string, 'too_small' | 'invalid_format' | 'invalid_value'>>;
    };

/**
 * Karar formu: kısmi iadede tutar ana birimle (ör. 300,50) girilir, alt birime çevrilir. Sınırlar
 * (en çok iade, kargo bedeli) API'de denetlenir; burada biçim.
 */
export function parseDecisionForm(form: FormData): DecisionFormResult {
  const outcome = DECISION_OUTCOMES.find((o) => o === form.get('outcome'));
  const reason = String(form.get('reason') ?? '').trim();
  const fields: Record<string, 'too_small' | 'invalid_format' | 'invalid_value'> = {};
  if (!outcome) fields.outcome = 'invalid_value';
  if (!reason) fields.reason = 'too_small';
  let refundMinor: number | undefined;
  if (outcome === 'PARTIAL_REFUND') {
    const raw = String(form.get('refund') ?? '');
    refundMinor = raw.trim() === '' ? undefined : hundredths(raw);
    if (raw.trim() === '') fields.refund = 'too_small';
    else if (!refundMinor) fields.refund = 'invalid_format';
  }
  if (Object.keys(fields).length > 0 || !outcome) return { ok: false, fields };
  return {
    ok: true,
    body: {
      outcome,
      ...(refundMinor === undefined ? {} : { refundMinor }),
      sendBack: outcome !== 'FULL_REFUND' && form.get('sendBack') === 'on',
      reason,
    },
  };
}
