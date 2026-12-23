import { parseAmountInput } from '@argus/i18n';
import {
  CLIENT_EVENTS,
  SERVER_EVENTS,
  type PresenceEvent,
  type PresenceState,
  type ReadEvent,
  type TypingEvent,
  type WatchAck,
} from '@argus/types';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useTranslation } from 'react-i18next';
import type {
  ConversationDetail,
  MessagePage,
  MessageView,
  OfferView,
} from './api/messaging-types';
import {
  lastReadMine,
  MESSAGE_MAX,
  mergeMessages,
  TYPING_EMIT_MS,
  TYPING_SHOWN_MS,
  withLatestOffers,
  type ReportReason,
} from './messaging';
import { pickPhotos, sendMessagePhoto } from './photos';
import { usePreferences } from './preferences';
import { setActiveConversation, usePush } from './push';
import { useRealtime } from './realtime';
import { useSession } from './session';

export type OfferResponse = 'accept' | 'reject' | 'withdraw';

type Load =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly message: string; readonly notFound: boolean }
  | { readonly status: 'ready'; readonly detail: ConversationDetail };

const path = (id: string) => `/v1/conversations/${encodeURIComponent(id)}`;

/**
 * Sohbet ekranının durumu (Faz 4d web ekranıyla aynı akış, ADR-0073). İletiler REST ile gider,
 * gerçek zamanlı kanaldan gelir; ikisi kimliğe göre birleşir. Kanal yoksa ekran yine çalışır.
 * Ekran açılınca ve uygulama önplana dönünce sohbet okundu sayılır.
 */
export function useConversation(id: string) {
  const { t } = useTranslation();
  const { api } = useSession();
  const { market, suggestedMarket, locale } = usePreferences();
  const realtime = useRealtime();
  const { suggest } = usePush();

  // Açık sohbetin push'u önplanda gösterilmez (ADR-0074).
  useEffect(() => {
    setActiveConversation(id);
    return () => setActiveConversation(null);
  }, [id]);
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [messages, setMessages] = useState<MessageView[]>([]);
  const [before, setBefore] = useState<string | null>(null);
  const [readByThemAt, setReadByThemAt] = useState<string | null>(null);
  const [presence, setPresence] = useState<PresenceState | null>(null);
  const [typingUntil, setTypingUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'sending' | 'photo' | 'offer' | 'older' | null>(null);
  const lastTyping = useRef(0);
  const alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );

  const detail = load.status === 'ready' ? load.detail : null;
  const counterpartId = detail?.counterpart.id ?? null;
  const { refreshUnread } = realtime;

  const markRead = useCallback(() => {
    void api.request(`${path(id)}/read`, { method: 'POST' }).then(() => refreshUnread());
  }, [api, id, refreshUnread]);

  const reloadDetail = useCallback(async () => {
    const result = await api.request<ConversationDetail>(path(id));
    if (!alive.current) return;
    if (result.ok) {
      setLoad({ status: 'ready', detail: result.data });
      setReadByThemAt(result.data.readByThemAt);
    } else {
      setLoad({
        status: 'error',
        message: result.error.message,
        notFound: result.error.status === 404,
      });
    }
  }, [api, id]);

  /** Son sayfa: kopukluktan veya teklif işleminden sonra eksik iletiler. */
  const reloadLatest = useCallback(async () => {
    const result = await api.request<MessagePage>(`${path(id)}/messages`);
    if (alive.current && result.ok) {
      setMessages((current) => mergeMessages(current, result.data.items));
    }
  }, [api, id]);

  useEffect(() => {
    let live = true;
    setLoad({ status: 'loading' });
    setMessages([]);
    void Promise.all([
      api.request<ConversationDetail>(path(id)),
      api.request<MessagePage>(`${path(id)}/messages`),
    ]).then(([conversation, page]) => {
      if (!live) return;
      if (!conversation.ok) {
        setLoad({
          status: 'error',
          message: conversation.error.message,
          notFound: conversation.error.status === 404,
        });
        return;
      }
      setLoad({ status: 'ready', detail: conversation.data });
      setReadByThemAt(conversation.data.readByThemAt);
      if (page.ok) {
        setMessages(mergeMessages([], page.data.items));
        setBefore(page.data.nextBefore);
      }
      markRead();
    });
    return () => {
      live = false;
    };
  }, [api, id, markRead]);

  // Uygulama önplana dönünce okundu (push'tan açılan sohbet arka planda kalmış olabilir).
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && detail) markRead();
    });
    return () => subscription.remove();
  }, [detail, markRead]);

  // Gerçek zamanlı olaylar.
  useEffect(() => {
    const offs = [
      realtime.on<{ conversationId: string; message: MessageView }>(
        SERVER_EVENTS.message,
        (event) => {
          if (event.conversationId !== id) return;
          setMessages((current) => mergeMessages(current, [event.message]));
          if (!event.message.fromMe) {
            setTypingUntil(0);
            markRead();
          }
        },
      ),
      realtime.on<ReadEvent>(SERVER_EVENTS.read, (event) => {
        if (event.conversationId === id && event.by === 'them') setReadByThemAt(event.at);
      }),
      realtime.on<TypingEvent>(SERVER_EVENTS.typing, (event) => {
        if (event.conversationId !== id) return;
        const at = Date.now();
        setNow(at);
        setTypingUntil(at + TYPING_SHOWN_MS);
      }),
      realtime.on<PresenceEvent>(SERVER_EVENTS.presence, (event) => {
        if (event.userId === counterpartId) {
          setPresence({ online: event.online, lastSeenAt: event.lastSeenAt });
        }
      }),
      // Her bağlanışta (ilki dahil) kaçan iletiler alınır.
      realtime.onConnect(() => {
        void reloadLatest();
      }),
    ];
    return () => {
      for (const off of offs) off();
    };
  }, [realtime, id, counterpartId, markRead, reloadLatest]);

  // Bağlanınca (ve yeniden bağlanınca) sohbet izlenir: yazıyor ve çevrimiçi bilgisi gelir.
  const { status: realtimeStatus, emit } = realtime;
  useEffect(() => {
    if (realtimeStatus !== 'live' || !detail) return;
    emit(CLIENT_EVENTS.watch, { conversationId: id }, ((ack: WatchAck) => {
      if (ack.ok) setPresence({ online: ack.online, lastSeenAt: ack.lastSeenAt });
    }) as (response: never) => void);
    return () => {
      emit(CLIENT_EVENTS.unwatch, { conversationId: id });
    };
  }, [realtimeStatus, emit, id, detail]);

  // "Yazıyor" kendiliğinden söner.
  useEffect(() => {
    if (typingUntil <= now) return;
    const timer = setTimeout(() => setNow(Date.now()), typingUntil - now);
    return () => clearTimeout(timer);
  }, [typingUntil, now]);

  const typing = () => {
    const at = Date.now();
    if (at - lastTyping.current < TYPING_EMIT_MS) return;
    if (emit(CLIENT_EVENTS.typing, { conversationId: id })) lastTyping.current = at;
  };

  const send = async (value: string): Promise<boolean> => {
    const text = value.trim();
    if (!text || text.length > MESSAGE_MAX) return false;
    setBusy('sending');
    const result = await api.request<MessageView>(`${path(id)}/messages`, {
      method: 'POST',
      body: { text },
    });
    if (!alive.current) return false;
    setBusy(null);
    if (!result.ok) {
      setError(result.error.message);
      return false;
    }
    setError(null);
    setMessages((current) => mergeMessages(current, [result.data]));
    // Yanıtı kaçırmamak için bildirim izni anlamlı anda önerilir (ADR-0074).
    suggest();
    return true;
  };

  const sendPhoto = async (source: 'camera' | 'library') => {
    const picked = await pickPhotos(source, 1);
    if (picked.status === 'denied') {
      setError(t('messages.photoDenied'));
      return;
    }
    if (picked.status === 'failed') {
      setError(t('messages.photoFailed'));
      return;
    }
    if (picked.status !== 'ok' || !picked.photos[0]) return;
    setBusy('photo');
    const result = await sendMessagePhoto(api, id, picked.photos[0], t('messages.photoFailed'));
    if (!alive.current) return;
    setBusy(null);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    setError(null);
    setMessages((current) => mergeMessages(current, [result.data]));
  };

  const currency = detail?.listing?.price?.currency ?? null;

  /** Teklif tutarı metinden; geçersizse hata ve false. */
  const makeOffer = async (amountText: string): Promise<boolean> => {
    const amount = currency ? parseAmountInput(amountText.trim(), currency, locale) : null;
    if (!amount || amount <= 0) {
      setError(t('messages.offerInvalid'));
      return false;
    }
    setBusy('offer');
    const result = await api.request<OfferView>(`${path(id)}/offers`, {
      method: 'POST',
      body: { amountMinor: amount },
    });
    if (!alive.current) return false;
    setBusy(null);
    if (!result.ok) {
      setError(result.error.message);
      return false;
    }
    setError(null);
    await reloadLatest();
    return true;
  };

  const respond = async (offer: OfferView, response: OfferResponse) => {
    setBusy('offer');
    const result = await api.request<OfferView>(
      `/v1/offers/${encodeURIComponent(offer.id)}/${response}`,
      { method: 'POST' },
    );
    if (!alive.current) return;
    setBusy(null);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    setError(null);
    await reloadLatest();
  };

  const loadOlder = async () => {
    if (!before || busy) return;
    setBusy('older');
    const result = await api.request<MessagePage>(
      `${path(id)}/messages?before=${encodeURIComponent(before)}`,
    );
    if (!alive.current) return;
    setBusy(null);
    if (result.ok) {
      setMessages((current) => mergeMessages(current, result.data.items));
      setBefore(result.data.nextBefore);
    }
  };

  /** Karşı tarafı engeller veya engeli kaldırır; sonra sohbet bilgisi tazelenir. */
  const setBlocked = async (blocked: boolean): Promise<boolean> => {
    if (!counterpartId) return false;
    const result = blocked
      ? await api.request('/v1/blocks', { method: 'POST', body: { userId: counterpartId } })
      : await api.request(`/v1/blocks/${encodeURIComponent(counterpartId)}`, {
          method: 'DELETE',
        });
    if (!alive.current) return false;
    if (!result.ok) {
      setError(result.error.message);
      return false;
    }
    setError(null);
    await reloadDetail();
    return true;
  };

  const report = async (reason: ReportReason, note: string): Promise<string | null> => {
    const trimmed = note.trim();
    const result = await api.request(`${path(id)}/reports`, {
      method: 'POST',
      body: { reason, ...(trimmed ? { note: trimmed } : {}) },
    });
    return result.ok ? null : result.error.message;
  };

  const shown = withLatestOffers(messages);
  return {
    load,
    detail,
    messages: shown,
    seenId: lastReadMine(shown, readByThemAt),
    hasOlder: before !== null,
    presence,
    typingNow: typingUntil > now,
    realtimeStatus,
    error,
    busy,
    market: market ?? suggestedMarket,
    locale,
    typing,
    send,
    sendPhoto,
    makeOffer,
    respond,
    loadOlder,
    setBlocked,
    report,
    clearError: () => setError(null),
  };
}

export type ConversationState = ReturnType<typeof useConversation>;
