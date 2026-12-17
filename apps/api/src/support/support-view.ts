import type { SupportConfig } from '@argus/config';
import { encodeId, type Market } from '@argus/types';
import type {
  SupportAttachment,
  SupportMessage,
  SupportTicket,
} from '../generated/prisma/client.js';
import { ticketReference } from './support-rules.js';

const iso = (date: Date | null) => date?.toISOString() ?? null;

/** Kullanıcı ve görevli listelerindeki satır. */
export function ticketSummary(market: Market, ticket: SupportTicket) {
  return {
    id: encodeId(market, ticket.id),
    number: ticket.number,
    reference: ticketReference(ticket.number),
    category: ticket.category,
    subject: ticket.subject,
    locale: ticket.locale,
    status: ticket.status,
    createdAt: ticket.createdAt.toISOString(),
    updatedAt: ticket.updatedAt.toISOString(),
    lastUserAt: ticket.lastUserAt.toISOString(),
    lastStaffAt: iso(ticket.lastStaffAt),
    closedAt: iso(ticket.closedAt),
  };
}

/** Görevli yanıtından sonra kullanıcı yazmazsa talebin kapanacağı an. */
export function autoCloseAt(ticket: SupportTicket, config: SupportConfig): string | null {
  if (ticket.status !== 'PENDING_USER' || !ticket.lastStaffAt) return null;
  return new Date(ticket.lastStaffAt.getTime() + config.autoCloseDays * 86_400_000).toISOString();
}

export type MessageWithFiles = SupportMessage & { attachments: SupportAttachment[] };

/** İleti görünümü; ek adresleri çağıran üretir (süreli imza). */
export function messageView(
  market: Market,
  message: MessageWithFiles,
  urls: readonly string[],
  author?: { name: string | null; mine: boolean },
) {
  return {
    id: encodeId(market, message.id),
    author: message.author,
    internal: message.internal,
    body: message.body,
    createdAt: message.createdAt.toISOString(),
    attachments: message.attachments.map((a, i) => ({
      contentType: a.contentType,
      size: a.size,
      url: urls[i] ?? '',
    })),
    ...(author ? { staff: author } : {}),
  };
}
