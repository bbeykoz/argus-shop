'use client';

import type { MessageWarning } from '@argus/config';
import { formatDateTime, formatMoney } from '@argus/i18n';
import type { Locale } from '@argus/types';
import { Badge, Button, cn } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { Link } from '../../i18n/navigation';
import { linkSegments, type MessageView, type OfferView } from '../../lib/messaging';

export interface BubbleContext {
  readonly locale: Locale;
  readonly timeZone: string;
  readonly platformHosts: readonly string[];
  /** Hazır metin (bütün dillerde) → anahtarı. */
  readonly quickTexts: Readonly<Record<string, string>>;
  /** Alıcıyım: kabul edilen teklifte ödemeye geçebilirim. */
  readonly buyer: boolean;
  readonly busy: boolean;
  readonly onRespond: (offer: OfferView, response: 'accept' | 'reject' | 'withdraw') => void;
  readonly onCounter: () => void;
}

/**
 * Platform dışına yönlendiren ileti uyarısı (Faz 4, ADR-0025): Güvenli Öde hatırlatması ve
 * bulunan her tür için kısa açıklama. İki tarafa da gösterilir.
 */
export function WarningBand({ warnings }: { readonly warnings: readonly MessageWarning[] }) {
  const t = useTranslations('messaging.warnings');
  const tPayment = useTranslations('payment');
  const tMessages = useTranslations('web.messages');
  if (warnings.length === 0) return null;
  return (
    <div
      role="note"
      className="flex flex-col gap-1 rounded-md border border-warning-foreground/20 bg-warning px-3 py-2 text-xs text-warning-foreground"
      data-testid="warning-band"
    >
      <strong>
        {tMessages('warningTitle')}: {tPayment('offPlatformWarning')}
      </strong>
      <ul className="list-disc pl-4">
        {warnings.map((warning) => (
          <li key={warning}>{t(warning)}</li>
        ))}
      </ul>
    </div>
  );
}

function MessageText({
  text,
  locale,
  platformHosts,
}: {
  readonly text: string;
  readonly locale: Locale;
  readonly platformHosts: readonly string[];
}) {
  return (
    <p className="text-sm break-words whitespace-pre-wrap">
      {linkSegments(text, locale, platformHosts).map((segment, index) =>
        segment.type === 'text' ? (
          <span key={index}>{segment.text}</span>
        ) : (
          <a
            key={index}
            href={segment.href}
            className="underline underline-offset-2"
            rel={segment.external ? 'nofollow ugc' : undefined}
          >
            {segment.text}
          </a>
        ),
      )}
    </p>
  );
}

/** Teklif kartı: tutar, durum, süre; yanıt düğmeleri yalnızca yetkili tarafa. */
export function OfferCard({
  offer,
  context,
}: {
  readonly offer: OfferView;
  readonly context: BubbleContext;
}) {
  const t = useTranslations('web.messages');
  const { locale, timeZone, busy } = context;
  const swap = offer.swap ?? null;
  const tone =
    offer.status === 'ACCEPTED' ? 'trust' : offer.status === 'PENDING' ? 'primary' : 'neutral';
  return (
    <div className="flex flex-col gap-2" data-testid="offer-card" data-status={offer.status}>
      <span className="text-xs font-medium opacity-80">
        {swap ? t('swap.title') : offer.fromMe ? t('offerMine') : t('offerTheirs')}
      </span>
      {swap ? (
        <>
          {swap.listingId ? (
            <Link
              href={{ pathname: '/listing/[slug]', params: { slug: `x-${swap.listingId}` } }}
              className="text-base font-bold underline underline-offset-2"
              data-testid="swap-listing"
            >
              {swap.title}
            </Link>
          ) : (
            <span className="text-base font-bold">{swap.title}</span>
          )}
          <span className="text-sm font-semibold" data-testid="swap-difference">
            {swap.payer
              ? t(`swap.${swap.payer}`, { amount: formatMoney(offer.amount, locale) })
              : t('swap.even')}
          </span>
        </>
      ) : (
        <span className="text-xl font-bold">{formatMoney(offer.amount, locale)}</span>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={tone}>{t(`offerStatus.${offer.status}`)}</Badge>
        {offer.status === 'PENDING' ? (
          <span className="text-xs opacity-80">
            {t('offerExpires', {
              time: formatDateTime(new Date(offer.expiresAt), locale, timeZone),
            })}
          </span>
        ) : null}
      </div>
      {offer.canRespond ? (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="trust"
            disabled={busy}
            onClick={() => context.onRespond(offer, 'accept')}
            data-testid="offer-accept"
          >
            {t('accept')}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => context.onRespond(offer, 'reject')}
          >
            {t('reject')}
          </Button>
          {swap ? null : (
            <Button size="sm" variant="ghost" disabled={busy} onClick={context.onCounter}>
              {t('counter')}
            </Button>
          )}
        </div>
      ) : null}
      {offer.status === 'PENDING' && offer.fromMe ? (
        <Button
          size="sm"
          variant="outline"
          className="self-start"
          disabled={busy}
          onClick={() => context.onRespond(offer, 'withdraw')}
        >
          {t('withdraw')}
        </Button>
      ) : null}
      {swap && offer.status === 'ACCEPTED' ? (
        <p className="text-xs" data-testid="swap-accepted">
          {t('swap.accepted')}
        </p>
      ) : null}
      {offer.status === 'ACCEPTED' && context.buyer && !swap ? (
        <Link
          href={{ pathname: '/checkout/[offerId]', params: { offerId: offer.id } }}
          className="text-sm font-semibold underline underline-offset-2"
          data-testid="offer-checkout"
        >
          {t('goCheckout')}
        </Link>
      ) : null}
    </div>
  );
}

/** Tek ileti: metin, fotoğraf, teklif kartı veya sistem satırı; altında uyarı bandı. */
export function MessageBubble({
  message,
  context,
  seen,
}: {
  readonly message: MessageView;
  readonly context: BubbleContext;
  readonly seen: boolean;
}) {
  const t = useTranslations('web.messages');
  const time = formatDateTime(new Date(message.createdAt), context.locale, context.timeZone);
  // Başka dildeki hazır soru okuyanın dilinde de yazılır: kendi çevirimizdir (ADR-0142).
  const { body } = message;
  const quick = body && Object.hasOwn(context.quickTexts, body) ? context.quickTexts[body] : null;
  const mine = quick ? t(`quick.${quick}` as 'quick.available') : null;
  if (message.kind === 'SYSTEM') {
    return (
      <li className="flex justify-center" data-testid="system-message">
        <span className="rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">
          {message.systemCode ? t(`system.${message.systemCode}` as 'system.offerAccepted') : null}{' '}
          · {time}
        </span>
      </li>
    );
  }
  return (
    <li
      className={cn('flex flex-col gap-1', message.fromMe ? 'items-end' : 'items-start')}
      data-testid="message"
      data-from-me={message.fromMe}
    >
      <div
        className={cn(
          'max-w-[85%] rounded-2xl px-3 py-2 sm:max-w-[70%]',
          message.fromMe ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground',
        )}
      >
        {message.redacted ? (
          <p className="text-sm italic opacity-80" data-testid="message-redacted">
            {t('redacted')}
          </p>
        ) : null}
        {message.kind === 'TEXT' && message.body ? (
          <MessageText
            text={message.body}
            locale={context.locale}
            platformHosts={context.platformHosts}
          />
        ) : null}
        {mine && mine !== body ? (
          <p
            className="mt-1 border-t border-current/20 pt-1 text-xs opacity-80"
            data-testid="quick-translated"
          >
            {mine}
          </p>
        ) : null}
        {message.kind === 'PHOTO' && message.photo ? (
          <a href={message.photo.full} target="_blank" rel="noopener noreferrer">
            {/* İmzalı, süreli adres: Next görsel iyileştirmesi kullanılmaz. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={message.photo.thumb}
              alt={t('photoAlt')}
              className="max-h-64 rounded-lg"
              loading="lazy"
            />
          </a>
        ) : null}
        {message.kind === 'OFFER' && message.offer ? (
          <OfferCard offer={message.offer} context={context} />
        ) : null}
      </div>
      <span className="text-[11px] text-muted-foreground">
        {time}
        {seen ? ` · ${t('seen')}` : ''}
      </span>
      {message.warnings.length > 0 ? (
        <div className="max-w-[85%] sm:max-w-[70%]">
          <WarningBand warnings={message.warnings} />
        </div>
      ) : null}
    </li>
  );
}
