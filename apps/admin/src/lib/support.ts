import { decodeId, type Market } from '@argus/types';

/** Destek masası (Faz 8j, ADR-0062): API `SupportDeskService` görünümleri. */

export const DESK_VIEWS = ['unassigned', 'mine', 'open', 'closed'] as const;
export type DeskView = (typeof DESK_VIEWS)[number];
export const SUPPORT_CATEGORIES = [
  'ACCOUNT',
  'ORDER',
  'PAYMENT',
  'LISTING',
  'TECHNICAL',
  'OTHER',
] as const;
export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number];
export const SUPPORT_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const;
export type SupportPriority = (typeof SUPPORT_PRIORITIES)[number];
export type TicketStatus = 'OPEN' | 'PENDING_USER' | 'CLOSED';
export type DeskAction = 'claim' | 'release' | 'reply' | 'close' | 'note' | 'update';

export interface Assignee {
  readonly name: string | null;
  readonly mine: boolean;
}

export interface DeskItem {
  readonly id: string;
  readonly reference: string;
  readonly category: SupportCategory;
  readonly subject: string;
  readonly locale: string;
  readonly status: TicketStatus;
  readonly priority: SupportPriority;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly respondBy: string | null;
  readonly overdue: boolean;
  readonly closedAt: string | null;
  readonly user: { readonly id: string; readonly name: string | null };
  readonly assignee: Assignee | null;
  readonly rating: number | null;
}

export interface DeskQueue {
  readonly counts: { readonly unassigned: number; readonly overdue: number; readonly mine: number };
  readonly items: readonly DeskItem[];
  readonly nextPage: number | null;
}

export interface DeskMessage {
  readonly id: string;
  readonly author: 'USER' | 'STAFF' | 'SYSTEM';
  readonly internal: boolean;
  readonly body: string;
  readonly createdAt: string;
  readonly attachments: readonly {
    readonly contentType: string;
    readonly size: number;
    readonly url: string;
  }[];
  readonly staff?: Assignee;
}

export interface DeskTicket extends Omit<DeskItem, 'user'> {
  readonly firstRespondedAt: string | null;
  readonly autoCloseAt: string | null;
  readonly closedBy: 'USER' | 'STAFF' | 'AUTO' | null;
  readonly ratingComment: string | null;
  readonly user: {
    readonly id: string;
    readonly name: string | null;
    readonly status: string | null;
    readonly locale: string | null;
    readonly memberSince: string | null;
  };
  readonly order: { readonly id: string; readonly title: string; readonly status: string } | null;
  readonly listing: { readonly id: string; readonly title: string; readonly status: string } | null;
  readonly actions: readonly DeskAction[];
  readonly messages: readonly DeskMessage[];
}

export const deskView = (value: unknown): DeskView =>
  DESK_VIEWS.find((v) => v === value) ?? 'unassigned';

export const deskCategory = (value: unknown): SupportCategory | undefined =>
  SUPPORT_CATEGORIES.find((c) => c === value);

export const deskPriority = (value: unknown): SupportPriority | undefined =>
  SUPPORT_PRIORITIES.find((p) => p === value);

/** Kuyruk sorgusu: varsayılan değerler yazılmaz. */
export function deskQuery(view: DeskView, category: SupportCategory | undefined, page: number) {
  const params = new URLSearchParams({ view });
  if (category) params.set('category', category);
  if (page > 0) params.set('page', String(page));
  return params.toString();
}

/** Talep kimliği bu markete mi ait (`tr_<uuid>`). */
export function isTicketOf(id: string, market: Market): boolean {
  return decodeId(id)?.market === market;
}

const SYSTEM = ['closedByUser', 'closedByStaff', 'closedAuto'] as const;
export type SystemMessage = (typeof SYSTEM)[number];
export const systemMessage = (body: string): SystemMessage | null =>
  SYSTEM.find((key) => key === body) ?? null;

export function priorityTone(priority: SupportPriority): 'accent' | 'primary' | 'neutral' {
  if (priority === 'URGENT') return 'accent';
  return priority === 'HIGH' ? 'primary' : 'neutral';
}
