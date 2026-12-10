'use client';

import { formatDateTime } from '@argus/i18n';
import { SERVER_EVENTS, type Locale } from '@argus/types';
import { Alert, Button, Card, cn, Label, Textarea } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, useTransition, type FormEvent } from 'react';
import type { Socket } from 'socket.io-client';
import {
  mergeChat,
  type ChatMessage,
  type ChatPage,
  type OrderMessageEvent,
} from '../../lib/digital';
import { orderChatPageAction, sendOrderChatAction } from '../../server/actions/digital';
import { WarningBand } from '../messaging/message-bubble';
import { acquireSocket, releaseSocket } from '../realtime/shared-socket';

/**
 * Aracılı hesap devrinin üçlü sohbeti (ADR-0041): alıcı, satıcı ve destek görevlisi. Yeni iletiler
 * gerçek zamanlı gelir (`order:message`); bağlantı yoksa sayfa yine çalışır (gönderilen ileti
 * listeye eklenir, diğerleri yenilemeyle gelir). Yeniden bağlanınca son sayfa REST'ten alınır.
 */
export function OrderChat({
  orderId,
  initial,
  locale,
  timeZone,
}: {
  readonly orderId: string;
  readonly initial: ChatPage;
  readonly locale: Locale;
  readonly timeZone: string;
}) {
  const t = useTranslations('web.digital.chat');
  const tChat = useTranslations('digital.chat');
  const [messages, setMessages] = useState<ChatMessage[]>(() => mergeChat([], initial.items));
  const [before, setBefore] = useState(initial.nextBefore);
  const [open, setOpen] = useState(initial.open);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [pending, start] = useTransition();
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    let stopped = false;
    let socket: Socket | null = null;
    let connectedBefore = false;
    const onMessage = (event: OrderMessageEvent) => {
      if (event.orderId === orderId) setMessages((current) => mergeChat(current, [event.message]));
    };
    const onConnect = () => {
      if (connectedBefore) {
        // Kopukluk sırasında kaçan iletiler.
        void orderChatPageAction(orderId).then((page) => {
          if (!page) return;
          setMessages((current) => mergeChat(current, page.items));
          setOpen(page.open);
        });
      }
      connectedBefore = true;
    };
    void acquireSocket().then((shared) => {
      if (stopped || !shared) return;
      socket = shared;
      socketRef.current = shared;
      shared.on('connect', onConnect);
      shared.on(SERVER_EVENTS.orderMessage, onMessage);
      if (shared.connected) connectedBefore = true;
    });
    return () => {
      stopped = true;
      if (socket) {
        socket.off('connect', onConnect);
        socket.off(SERVER_EVENTS.orderMessage, onMessage);
      }
      socketRef.current = null;
      releaseSocket();
    };
  }, [orderId]);

  const send = (event: FormEvent) => {
    event.preventDefault();
    const value = text.trim();
    if (!value) return;
    start(async () => {
      const result = await sendOrderChatAction(orderId, value);
      if (result.status === 'success' && result.data) {
        const sent = result.data;
        setMessages((current) => mergeChat(current, [sent]));
        setText('');
        setError(undefined);
      } else {
        setError(result.fields?.text ?? result.message);
      }
    });
  };

  const older = () =>
    start(async () => {
      if (!before) return;
      const page = await orderChatPageAction(orderId, before);
      if (!page) return;
      setMessages((current) => mergeChat(current, page.items));
      setBefore(page.nextBefore);
    });

  return (
    <Card className="flex flex-col gap-3" data-testid="order-chat">
      <div className="flex flex-col">
        <h2 className="font-semibold">{t('title')}</h2>
        <p className="text-xs text-muted-foreground">{t('hint')}</p>
      </div>
      {before ? (
        <Button type="button" variant="ghost" size="sm" className="self-center" onClick={older}>
          {t('older')}
        </Button>
      ) : null}
      <ol className="flex flex-col gap-2" aria-live="polite" data-testid="chat-messages">
        {messages.length === 0 ? (
          <li className="text-center text-sm text-muted-foreground">{t('empty')}</li>
        ) : null}
        {messages.map((message) =>
          message.systemCode ? (
            <li
              key={message.id}
              className="self-center rounded-full bg-muted px-3 py-1 text-center text-xs text-muted-foreground"
              data-testid="chat-system"
            >
              {tChat(`system.${message.systemCode}`)}
            </li>
          ) : (
            <li
              key={message.id}
              className={cn(
                'flex max-w-[85%] flex-col gap-1 rounded-lg px-3 py-2',
                message.mine
                  ? 'self-end bg-primary text-primary-foreground'
                  : message.side === 'SUPPORT'
                    ? 'self-start border border-trust bg-trust-muted'
                    : 'self-start bg-muted',
              )}
              data-testid="chat-message"
              data-side={message.side ?? undefined}
            >
              <span className="text-xs font-semibold">
                {message.mine ? t('you') : message.side ? tChat(`sides.${message.side}`) : null}
              </span>
              {message.redacted ? (
                <p className="text-sm italic">{t('redacted')}</p>
              ) : (
                <p className="text-sm break-words whitespace-pre-wrap">{message.body}</p>
              )}
              <WarningBand warnings={message.warnings} />
              <time className="text-[11px] opacity-70" dateTime={message.createdAt}>
                {formatDateTime(new Date(message.createdAt), locale, timeZone)}
              </time>
            </li>
          ),
        )}
      </ol>
      {open ? (
        <form onSubmit={send} className="flex items-end gap-2">
          <div className="flex flex-1 flex-col gap-1">
            <Label htmlFor="order-chat-text" className="sr-only">
              {t('label')}
            </Label>
            <Textarea
              id="order-chat-text"
              rows={2}
              value={text}
              maxLength={2000}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('placeholder')}
              data-testid="chat-input"
            />
          </div>
          <Button type="submit" disabled={pending || !text.trim()} data-testid="chat-send">
            {t('send')}
          </Button>
        </form>
      ) : (
        <p className="text-sm text-muted-foreground" data-testid="chat-closed">
          {t('closed')}
        </p>
      )}
      {error ? <Alert tone="danger">{error}</Alert> : null}
    </Card>
  );
}
