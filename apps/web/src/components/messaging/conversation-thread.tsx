'use client';

import { formatDateTime } from '@argus/i18n';
import type { PresenceState } from '@argus/types';
import type { Currency, Locale } from '@argus/types';
import { Alert, Button, Input, Label, Textarea } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from 'react';
import { getPathname } from '../../i18n/navigation';
import {
  lastReadMine,
  mergeMessages,
  withLatestOffers,
  type ConversationDetail,
  type MessageView,
  type OfferView,
} from '../../lib/messaging';
import {
  makeOfferAction,
  markReadAction,
  olderMessagesAction,
  respondOfferAction,
  sendMessageAction,
  sendPhotoAction,
} from '../../server/actions/messaging';
import { openQuestion, sellerReplies, type ChatFacts } from '../../lib/quick-chat';
import { MessageBubble, type BubbleContext } from './message-bubble';
import { QUICK_CHIP, QuickQuestions } from './quick-questions';
import { useRealtime } from './use-realtime';

const MESSAGE_MAX = 2000;
const TYPING_SHOWN_MS = 4_000;

export interface ConversationThreadProps {
  readonly detail: ConversationDetail;
  readonly initial: readonly MessageView[];
  readonly nextBefore: string | null;
  readonly locale: Locale;
  readonly timeZone: string;
  readonly currency: Currency;
  readonly platformHosts: readonly string[];
  /** İlanda yazanlar: hazır soruların bir kısmı buradan yanıtlanır (ADR-0142). */
  readonly facts: ChatFacts | null;
  /** Hazır metin (bütün dillerde) → anahtarı. */
  readonly quickTexts: Readonly<Record<string, string>>;
  /** Hesap yaptırım altında ileti yazamıyorsa yazma alanının yerine gösterilir (Faz 7h). */
  readonly closedNote?: ReactNode;
  /** İlan sayfasındaki "Teklif ver" ile gelindi: teklif formu açık başlar (giydirme c). */
  readonly offerFirst?: boolean;
}

/**
 * Sohbet ekranı (Faz 4d). İletiler REST ile gönderilir, gerçek zamanlı kanaldan gelir; ikisi
 * kimliğe göre birleştirilir. Kanal yoksa ekran yine çalışır, yalnızca canlı güncelleme olmaz.
 */
export function ConversationThread(props: ConversationThreadProps) {
  const { detail, locale, timeZone, platformHosts } = props;
  const t = useTranslations('web.messages');
  const router = useRouter();
  const [messages, setMessages] = useState<MessageView[]>(() => mergeMessages([], props.initial));
  const [before, setBefore] = useState(props.nextBefore);
  const [readByThemAt, setReadByThemAt] = useState(detail.readByThemAt);
  const [presence, setPresence] = useState<PresenceState | null>(null);
  const [typingUntil, setTypingUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [offerOpen, setOfferOpen] = useState(props.offerFirst ?? false);
  const [offerAmount, setOfferAmount] = useState('');
  const [pending, startTransition] = useTransition();
  const listEnd = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);

  const blocked = detail.blockedByMe || detail.blockedByThem;
  const canSend = !blocked && detail.counterpart.available && !props.closedNote;
  const offersEnabled = detail.offersEnabled && canSend && detail.listing?.status === 'ACTIVE';

  const markRead = () => {
    if (document.visibilityState === 'visible') void markReadAction(detail.id);
  };

  const { status, typing } = useRealtime(detail.id, detail.counterpart.id, {
    onMessage: (message) => {
      setMessages((current) => mergeMessages(current, [message]));
      if (!message.fromMe) {
        setTypingUntil(0);
        markRead();
      }
    },
    onRead: (event) => {
      if (event.by === 'them') setReadByThemAt(event.at);
    },
    onTyping: () => setTypingUntil(Date.now() + TYPING_SHOWN_MS),
    onPresence: setPresence,
    onSync: () => run(reloadLatest),
  });

  // İlk açılışta ve sekmeye dönünce okundu; "yazıyor" kendiliğinden söner.
  useEffect(() => {
    markRead();
    const onVisible = () => markRead();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail.id]);
  useEffect(() => {
    if (typingUntil <= now) return;
    const timer = setTimeout(() => setNow(Date.now()), typingUntil - now);
    return () => clearTimeout(timer);
  }, [typingUntil, now]);
  useEffect(() => {
    // Geniş ekranda iletiler kendi kutusunda kayar: sayfa yerinde kalır.
    const box = scroller.current;
    if (box && getComputedStyle(box).overflowY === 'auto') box.scrollTop = box.scrollHeight;
    else listEnd.current?.scrollIntoView({ block: 'end' });
  }, [messages.length]);

  const shown = withLatestOffers(messages);
  const seenId = lastReadMine(shown, readByThemAt);
  const asked = detail.side === 'SELLER' ? openQuestion(shown, props.quickTexts) : null;

  const run = (task: () => Promise<void>) => startTransition(task);

  /** Teklif işleminden sonra son sayfa (kanal kapalıysa da kart ve sistem iletisi görünsün). */
  const reloadLatest = async () => {
    const page = await olderMessagesAction(detail.id);
    setMessages((current) => mergeMessages(current, page.items));
  };

  const send = (value: string) =>
    run(async () => {
      const body = value.trim();
      if (!body) return;
      const result = await sendMessageAction(detail.id, body);
      if (result.status === 'success' && result.data) {
        setMessages((current) => mergeMessages(current, [result.data!]));
        setText('');
        setError(null);
      } else {
        setError(result.message ?? null);
      }
    });

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    send(text);
  };

  const onPhoto = (file: File | undefined) => {
    if (!file) return;
    run(async () => {
      const form = new FormData();
      form.set('photo', file);
      const result = await sendPhotoAction(detail.id, form);
      if (result.status === 'success' && result.data) {
        setMessages((current) => mergeMessages(current, [result.data!]));
        setError(null);
      } else {
        setError(result.message ?? null);
      }
      if (photoInput.current) photoInput.current.value = '';
    });
  };

  const submitOffer = (event: FormEvent) => {
    event.preventDefault();
    run(async () => {
      const result = await makeOfferAction(detail.id, props.currency, offerAmount);
      if (result.status === 'success') {
        setOfferOpen(false);
        setOfferAmount('');
        setError(null);
        await reloadLatest();
      } else {
        setError(result.message ?? null);
      }
    });
  };

  const respond = (offer: OfferView, response: 'accept' | 'reject' | 'withdraw') =>
    run(async () => {
      const result = await respondOfferAction(offer.id, response);
      if (result.status !== 'success') {
        setError(result.message ?? null);
        return;
      }
      setError(null);
      const checkout = result.data?.checkoutOfferId;
      if (checkout && detail.side === 'BUYER') {
        router.push(
          getPathname({
            href: { pathname: '/checkout/[offerId]', params: { offerId: checkout } },
            locale,
          }),
        );
        return;
      }
      await reloadLatest();
    });

  const loadOlder = () =>
    run(async () => {
      if (!before) return;
      const page = await olderMessagesAction(detail.id, before);
      setMessages((current) => mergeMessages(current, page.items));
      setBefore(page.nextBefore);
    });

  const context: BubbleContext = {
    locale,
    timeZone,
    platformHosts,
    quickTexts: props.quickTexts,
    buyer: detail.side === 'BUYER',
    busy: pending,
    onRespond: respond,
    onCounter: () => setOfferOpen(true),
  };

  const theyAreTyping = typingUntil > now;

  return (
    <div className="flex flex-col gap-3 lg:min-h-0 lg:flex-1" data-testid="conversation-thread">
      <p className="text-xs text-muted-foreground" data-testid="presence" aria-live="polite">
        {theyAreTyping
          ? t('typing')
          : presence?.online
            ? t('online')
            : presence?.lastSeenAt
              ? t('lastSeen', {
                  time: formatDateTime(new Date(presence.lastSeenAt), locale, timeZone),
                })
              : null}
      </p>
      {status === 'off' ? <Alert tone="info">{t('realtimeOff')}</Alert> : null}
      {!detail.offersEnabled ? <Alert tone="info">{t('crossMarket')}</Alert> : null}

      <div
        ref={scroller}
        className="flex flex-col gap-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-2"
      >
        {before ? (
          <Button
            variant="ghost"
            size="sm"
            className="self-center"
            onClick={loadOlder}
            disabled={pending}
          >
            {t('older')}
          </Button>
        ) : null}
        <ol className="flex flex-col gap-3" aria-live="polite" data-testid="messages">
          {shown.map((message) => (
            <MessageBubble
              key={message.id}
              message={message}
              context={context}
              seen={message.id === seenId}
            />
          ))}
        </ol>
        <div ref={listEnd} />
      </div>

      {error ? (
        <Alert tone="danger" data-testid="thread-error">
          {error}
        </Alert>
      ) : null}

      {blocked ? (
        <Alert tone="warning">{detail.blockedByMe ? t('blockedByMe') : t('blockedByThem')}</Alert>
      ) : props.closedNote ? (
        props.closedNote
      ) : canSend ? (
        <div className="flex flex-col gap-2 border-t border-border pt-3">
          {detail.side === 'BUYER' ? (
            <QuickQuestions facts={props.facts} locale={locale} disabled={pending} onAsk={send} />
          ) : (
            <ul
              aria-label={asked ? t('quickAnswer') : t('quickTitle')}
              className="flex gap-2 overflow-x-auto pb-1 contain-inline-size sm:flex-wrap sm:overflow-visible sm:pb-0"
            >
              {asked ? (
                <li className="shrink-0 self-center text-xs font-semibold text-trust">
                  {t('quickAnswer')}
                </li>
              ) : null}
              {sellerReplies(asked, props.facts).map((key) => (
                <li key={key} className="shrink-0 sm:shrink">
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => send(t(`quick.${key}`))}
                    className={QUICK_CHIP}
                    data-testid="quick-reply"
                  >
                    {t(`quick.${key}`)}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {offerOpen && offersEnabled ? (
            <form
              onSubmit={submitOffer}
              className="flex flex-wrap items-end gap-2"
              data-testid="offer-form"
            >
              <div className="flex flex-col gap-1">
                <Label htmlFor="offer-amount">{t('offerAmount')}</Label>
                <Input
                  id="offer-amount"
                  inputMode="decimal"
                  value={offerAmount}
                  onChange={(event) => setOfferAmount(event.target.value)}
                  required
                  className="w-40"
                />
              </div>
              <Button type="submit" variant="trust" disabled={pending}>
                {t('offerSubmit')}
              </Button>
            </form>
          ) : null}
          <form onSubmit={onSubmit} className="flex items-end gap-2">
            <div className="flex flex-1 flex-col gap-1">
              <Label htmlFor="message-text" className="sr-only">
                {t('composer')}
              </Label>
              <Textarea
                id="message-text"
                value={text}
                maxLength={MESSAGE_MAX}
                rows={2}
                placeholder={t('placeholder')}
                onChange={(event) => {
                  setText(event.target.value);
                  typing();
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    send(text);
                  }
                }}
                data-testid="message-input"
              />
            </div>
            <Button type="submit" disabled={pending || !text.trim()} data-testid="message-send">
              {pending ? t('sending') : t('send')}
            </Button>
          </form>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() => photoInput.current?.click()}
            >
              {t('attach')}
            </Button>
            <input
              ref={photoInput}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              aria-label={t('attach')}
              onChange={(event) => onPhoto(event.target.files?.[0])}
              data-testid="photo-input"
            />
            {offersEnabled && !offerOpen ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setOfferOpen(true)}
                data-testid="offer-open"
              >
                {t('offerTitle')}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
