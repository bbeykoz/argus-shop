import { cache } from 'react';
import type {
  CheckoutView,
  ConversationDetail,
  ConversationSummary,
  MessagePage,
} from '../lib/messaging';
import { api } from './api';
import { currentUser } from './session';

/** Mesajlaşma okumaları (istek başına bir kez). Kimlikler marketi taşır (`tr_<uuid>`). */

const ID = /^[a-z]{2}_[0-9a-f-]{36}$/;
const query = (params: Record<string, string | undefined>) => {
  const search = new URLSearchParams(
    Object.entries(params).filter((e): e is [string, string] => e[1] !== undefined),
  ).toString();
  return search ? `?${search}` : '';
};

export const loadInbox = cache(
  async (
    cursor?: string,
  ): Promise<{ items: readonly ConversationSummary[]; nextCursor: string | null }> => {
    const result = await api<{ items: ConversationSummary[]; nextCursor: string | null }>(
      `/v1/conversations${query({ cursor })}`,
    );
    return result.ok ? result.data : { items: [], nextCursor: null };
  },
);

export const loadConversation = cache(async (id: string): Promise<ConversationDetail | null> => {
  if (!ID.test(id)) return null;
  const result = await api<ConversationDetail>(`/v1/conversations/${id}`);
  return result.ok ? result.data : null;
});

export async function loadMessages(id: string, before?: string): Promise<MessagePage> {
  if (!ID.test(id)) return { items: [], nextBefore: null };
  const result = await api<MessagePage>(`/v1/conversations/${id}/messages${query({ before })}`);
  return result.ok ? result.data : { items: [], nextBefore: null };
}

/** Okunmamış iletisi olan sohbet sayısı (oturum yoksa 0); okunamadıysa null. */
export const loadUnread = cache(async (): Promise<number | null> => {
  if (!(await currentUser())) return 0;
  const result = await api<{ conversations: number }>('/v1/conversations/unread');
  return result.ok ? result.data.conversations : null;
});

export const loadCheckout = cache(async (offerId: string): Promise<CheckoutView | null> => {
  if (!ID.test(offerId)) return null;
  const result = await api<CheckoutView>(`/v1/offers/${offerId}/checkout`);
  return result.ok ? result.data : null;
});
