import type { Locale } from '@argus/types';

/** Destek talepleri (Faz 8j, ADR-0062): API görünümleri ve istemci yardımcıları. */

export const SUPPORT_CATEGORIES = [
  'ACCOUNT',
  'ORDER',
  'PAYMENT',
  'LISTING',
  'TECHNICAL',
  'OTHER',
] as const;
export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number];
export type TicketStatus = 'OPEN' | 'PENDING_USER' | 'CLOSED';
export type TicketListView = 'open' | 'closed';

export interface TicketSummary {
  readonly id: string;
  readonly number: number;
  readonly reference: string;
  readonly category: SupportCategory;
  readonly subject: string;
  readonly locale: Locale;
  readonly status: TicketStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly lastUserAt: string;
  readonly lastStaffAt: string | null;
  readonly closedAt: string | null;
}

export interface TicketMessage {
  readonly id: string;
  readonly author: 'USER' | 'STAFF' | 'SYSTEM';
  readonly body: string;
  readonly createdAt: string;
  readonly attachments: readonly {
    readonly contentType: string;
    readonly size: number;
    readonly url: string;
  }[];
}

export interface TicketDetail extends TicketSummary {
  readonly order: { readonly id: string; readonly title: string } | null;
  readonly listing: { readonly id: string; readonly title: string } | null;
  readonly autoCloseAt: string | null;
  readonly closedBy: 'USER' | 'STAFF' | 'AUTO' | null;
  readonly rating: number | null;
  readonly ratingComment: string | null;
  readonly canReply: boolean;
  readonly canClose: boolean;
  readonly canRate: boolean;
  readonly messages: readonly TicketMessage[];
}

export interface TicketPage {
  readonly items: readonly TicketSummary[];
  readonly nextPage: number | null;
}

/** Canlı destek durumu (`GET /v1/support/live-chat`). */
export interface LiveChatStatus {
  readonly available: boolean;
  readonly reason: 'disabled' | 'outsideHours' | null;
  readonly hours: {
    readonly days: readonly number[];
    readonly from: string;
    readonly to: string;
    readonly timeZone: string;
  };
  readonly widget: {
    readonly provider: string;
    readonly siteId: string;
    readonly scriptUrl: string | null;
    readonly user: {
      readonly userId: string;
      readonly name: string | null;
      readonly locale: Locale;
      readonly hash: string;
    };
  } | null;
}

export const SUPPORT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const SUPPORT_PDF_TYPE = 'application/pdf';
export const SUPPORT_ACCEPT = [...SUPPORT_IMAGE_TYPES, SUPPORT_PDF_TYPE].join(',');

export interface AttachmentLimits {
  readonly max: number;
  readonly imageMaxBytes: number;
  readonly pdfMaxBytes: number;
}

/** Seçilen dosyanın sorunu (tür veya boyut); uygunsa null. */
export function attachmentProblem(
  file: { readonly type: string; readonly size: number },
  limits: AttachmentLimits,
): 'type' | 'size' | null {
  const image = (SUPPORT_IMAGE_TYPES as readonly string[]).includes(file.type);
  if (!image && file.type !== SUPPORT_PDF_TYPE) return 'type';
  return file.size > (image ? limits.imageMaxBytes : limits.pdfMaxBytes) ? 'size' : null;
}

const TICKET_ID = /^[a-z]{2}_[0-9a-f-]{36}$/;
export const isTicketId = (id: string) => TICKET_ID.test(id);

export const ticketListView = (value: unknown): TicketListView =>
  value === 'closed' ? 'closed' : 'open';

/** Sorgu parametresindeki sayfa (0–999); geçersizse 0. */
export function pageParam(value: unknown): number {
  const number = typeof value === 'string' ? Number(value) : 0;
  return Number.isInteger(number) && number >= 0 && number < 1000 ? number : 0;
}

/** Yeni talep formunda konu ön seçimi (`?category=`); bilinmeyen değer yok sayılır. */
export const categoryParam = (value: unknown): SupportCategory | undefined =>
  SUPPORT_CATEGORIES.find((c) => c === value);

/** Sistem iletisi anahtarı; bilinmeyen anahtar gösterilmez. */
export const SYSTEM_MESSAGES = ['closedByUser', 'closedByStaff', 'closedAuto'] as const;
export type SystemMessage = (typeof SYSTEM_MESSAGES)[number];
export const systemMessage = (body: string): SystemMessage | null =>
  SYSTEM_MESSAGES.find((key) => key === body) ?? null;

/** Durum rozeti tonu: kullanıcının yanıtı bekleniyorsa vurgulu. */
export function statusTone(status: TicketStatus): 'accent' | 'neutral' | 'trust' {
  if (status === 'PENDING_USER') return 'accent';
  return status === 'OPEN' ? 'trust' : 'neutral';
}

/** Görüntülenecek hafta günleri aralığı (1 = Pazartesi): ardışık ise `ilk–son`. */
export function dayRange(days: readonly number[]): { from: number; to: number } | null {
  if (days.length === 0) return null;
  const sorted = [...days].sort((a, b) => a - b);
  const contiguous = sorted.every((d, i) => i === 0 || d === sorted[i - 1]! + 1);
  return contiguous ? { from: sorted[0]!, to: sorted.at(-1)! } : null;
}
