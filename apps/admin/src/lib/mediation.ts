import { decodeId, type Market } from '@argus/types';
import type { MoneyView } from './moderation';

/** Aracılı devir siparişi (API `MediationService` görünümü, ADR-0041). */
export interface MediationOrder {
  readonly id: string;
  readonly status: string;
  readonly listing: { readonly id: string; readonly title: string };
  readonly amounts: { readonly buyerTotal: MoneyView; readonly sellerCommission: MoneyView };
  readonly paidAt: string | null;
  readonly accountSubmittedAt: string | null;
  readonly mediationVerifiedAt: string | null;
  readonly deliveredAt: string | null;
  readonly completedAt: string | null;
  readonly cancelledAt: string | null;
  readonly deadlines: {
    readonly ship: string | null;
    readonly autoRefund: string | null;
    readonly approve: string | null;
  };
  readonly support: {
    readonly claimed: boolean;
    readonly mine: boolean;
    readonly claimedAt: string | null;
  };
  readonly actions: readonly MediationAction[];
}

export type MediationAction = 'claim' | 'release' | 'chat' | 'account' | 'verify' | 'reject';
export type ChatSide = 'BUYER' | 'SELLER' | 'SUPPORT';
export type ChatSystemCode =
  | 'supportJoined'
  | 'supportLeft'
  | 'accountSubmitted'
  | 'accountUpdated'
  | 'mediationVerified'
  | 'mediationRejected';

export interface ChatMessage {
  readonly id: string;
  readonly side: ChatSide | null;
  readonly mine: boolean;
  readonly body: string | null;
  readonly systemCode: ChatSystemCode | null;
  readonly warnings: readonly string[];
  readonly redacted: boolean;
  readonly createdAt: string;
}

export interface ChatPage {
  readonly open: boolean;
  /** En yeniden eskiye. */
  readonly items: readonly ChatMessage[];
  readonly nextBefore: string | null;
}

export interface MediationQueue {
  readonly items: readonly MediationOrder[];
}

export interface MediationDetail {
  readonly order: MediationOrder;
  readonly messages: ChatPage;
}

/** Satıcının ilettiği hesap bilgileri (yalnızca üstlenen görevliye, her gösterim kayıtlı). */
export interface AccountDetails {
  readonly login: string;
  readonly password: string;
  readonly email?: string;
  readonly emailPassword?: string;
  readonly notes?: string;
}

export type MediationView = 'open' | 'mine';

export function mediationView(value: unknown): MediationView {
  return value === 'mine' ? 'mine' : 'open';
}

/** Adresteki sipariş kimliği bu markete mi ait (başka marketin kimliği 404). */
export function isOrderOf(id: string, market: Market): boolean {
  return decodeId(id)?.market === market;
}

/** Sohbet eskiden yeniye (API en yeniden eskiye döner). */
export function chronological(page: ChatPage): ChatMessage[] {
  return [...page.items].reverse();
}
