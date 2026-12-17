import { cache } from 'react';
import {
  isTicketId,
  type TicketDetail,
  type TicketListView,
  type TicketPage,
} from '../lib/support';
import { api } from './api';

/** Destek talebi okumaları (Faz 8j, ADR-0062). */

export const loadTickets = cache(
  async (view: TicketListView, page: number): Promise<TicketPage | null> => {
    const result = await api<TicketPage>(`/v1/support/tickets?view=${view}&page=${page}`);
    return result.ok ? result.data : null;
  },
);

export const loadTicket = cache(async (id: string): Promise<TicketDetail | null> => {
  if (!isTicketId(id)) return null;
  const result = await api<TicketDetail>(`/v1/support/tickets/${id}`);
  return result.ok ? result.data : null;
});
