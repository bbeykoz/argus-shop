import { messageParts, type MessageWarning } from '@argus/config';
import { formatDateTime, formatMoney } from '@argus/i18n';
import type { Locale } from '@argus/types';
import { Image } from 'expo-image';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { MessageView, OfferView } from '../../lib/api/messaging-types';
import type { OfferResponse } from '../../lib/use-conversation';
import { useOpenLink } from '../../lib/use-open-link';
import { RADIUS, SPACE, TYPE, usePalette } from '../../theme';
import { ImageViewer } from '../image-viewer';
import { Button } from '../ui';

export interface BubbleContext {
  readonly locale: Locale;
  readonly timeZone: string;
  /** Alıcıyım: kabul edilen teklifte ödemeye geçebilirim. */
  readonly buyer: boolean;
  readonly busy: boolean;
  readonly onRespond: (offer: OfferView, response: OfferResponse) => void;
  readonly onCounter: () => void;
  readonly onCheckout: (offer: OfferView) => void;
}

/**
 * Platform dışına yönlendiren ileti uyarısı (ADR-0025): Güvenli Öde hatırlatması ve bulunan her
 * tür için kısa açıklama. İki tarafa da gösterilir.
 */
export function WarningBand({ warnings }: { readonly warnings: readonly MessageWarning[] }) {
  const { t } = useTranslation();
  const palette = usePalette();
  if (warnings.length === 0) return null;
  const title = `${t('messages.warningTitle')}: ${t('payment:offPlatformWarning')}`;
  return (
    <View
      accessibilityRole="summary"
      style={[styles.warning, { backgroundColor: palette.warning }]}
      testID="warning-band"
    >
      <Text style={[TYPE.label, { color: palette.warningForeground }]}>{title}</Text>
      {warnings.map((warning) => (
        <Text key={warning} style={[TYPE.small, { color: palette.warningForeground }]}>
          {`• ${t(`messaging:warnings.${warning}`)}`}
        </Text>
      ))}
    </View>
  );
}

/**
 * İleti metni: bağlantılar dokunulabilir (ADR-0093). Platform bağlantısı uygulamada açılır,
 * platform dışı bağlantı uyarıdan geçer (oltalama). Metin seçilip kopyalanabilir.
 */
function MessageText({
  text,
  color,
  messageId,
}: {
  readonly text: string;
  readonly color: string;
  readonly messageId: string;
}) {
  const open = useOpenLink();
  const parts = messageParts(text);
  return (
    <Text selectable style={[TYPE.body, { color }]}>
      {parts.map((part, index) =>
        part.type === 'text' ? (
          part.text
        ) : (
          <Text
            key={index}
            accessibilityRole="link"
            onPress={() => void open(part.url)}
            style={styles.link}
            testID={`message-link-${messageId}-${index}`}
          >
            {part.text}
          </Text>
        ),
      )}
    </Text>
  );
}

/** Teklif kartı: tutar, durum, süre; yanıt düğmeleri yalnızca yetkili tarafa. */
export function OfferCard({
  offer,
  context,
  onPrimary,
}: {
  readonly offer: OfferView;
  readonly context: BubbleContext;
  readonly onPrimary: boolean;
}) {
  const { t } = useTranslation();
  const palette = usePalette();
  const color = onPrimary ? palette.primaryForeground : palette.foreground;
  const swap = offer.swap ?? null;
  const amount = formatMoney(offer.amount, context.locale);
  const expires = t('messages.offerExpires', {
    time: formatDateTime(new Date(offer.expiresAt), context.locale, context.timeZone),
  });
  return (
    <View style={styles.offer} testID={`offer-${offer.id}`}>
      <Text style={[TYPE.small, { color }]}>
        {swap
          ? t('messages.swap.title')
          : offer.fromMe
            ? t('messages.offerMine')
            : t('messages.offerTheirs')}
      </Text>
      <Text style={[TYPE.title, { color }]}>{swap ? swap.title : amount}</Text>
      {swap ? (
        <Text style={[TYPE.label, { color }]} testID={`offer-swap-${offer.id}`}>
          {swap.payer ? t(`messages.swap.${swap.payer}`, { amount }) : t('messages.swap.even')}
        </Text>
      ) : null}
      <Text style={[TYPE.label, { color }]} testID={`offer-status-${offer.id}`}>
        {t(`messages.offerStatus.${offer.status}`)}
      </Text>
      {offer.status === 'PENDING' ? <Text style={[TYPE.small, { color }]}>{expires}</Text> : null}
      {offer.canRespond ? (
        <View style={styles.actions}>
          <Button
            label={t('messages.accept')}
            onPress={() => context.onRespond(offer, 'accept')}
            disabled={context.busy}
            testID="offer-accept"
          />
          <Button
            label={t('messages.reject')}
            variant="secondary"
            onPress={() => context.onRespond(offer, 'reject')}
            disabled={context.busy}
            testID="offer-reject"
          />
          {swap ? null : (
            <Button
              label={t('messages.counter')}
              variant="link"
              onPress={context.onCounter}
              disabled={context.busy}
              testID="offer-counter"
            />
          )}
        </View>
      ) : null}
      {offer.status === 'PENDING' && offer.fromMe ? (
        <Button
          label={t('messages.withdraw')}
          variant="secondary"
          onPress={() => context.onRespond(offer, 'withdraw')}
          disabled={context.busy}
          testID="offer-withdraw"
        />
      ) : null}
      {offer.status === 'ACCEPTED' && context.buyer && !swap ? (
        <Button
          label={t('messages.goCheckout')}
          onPress={() => context.onCheckout(offer)}
          testID="offer-checkout"
        />
      ) : null}
    </View>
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
  const { t } = useTranslation();
  const palette = usePalette();
  const [viewing, setViewing] = useState<number | null>(null);
  const time = formatDateTime(new Date(message.createdAt), context.locale, context.timeZone);
  if (message.kind === 'SYSTEM') {
    const label = message.systemCode ? t(`messages.system.${message.systemCode}`) : '';
    return (
      <View style={styles.system} testID={`system-${message.id}`}>
        <Text style={[TYPE.small, styles.systemText, { color: palette.mutedForeground }]}>
          {`${label} · ${time}`}
        </Text>
      </View>
    );
  }
  const mine = message.fromMe;
  const fg = mine ? palette.primaryForeground : palette.foreground;
  const meta = seen ? `${time} · ${t('messages.seen')}` : time;
  return (
    <View style={[styles.row, mine ? styles.mine : styles.theirs]} testID={`message-${message.id}`}>
      <View style={[styles.bubble, { backgroundColor: mine ? palette.primary : palette.card }]}>
        {message.redacted ? (
          <Text style={[TYPE.small, styles.redacted, { color: fg }]}>{t('messages.redacted')}</Text>
        ) : null}
        {message.kind === 'TEXT' && message.body ? (
          <MessageText text={message.body} color={fg} messageId={message.id} />
        ) : null}
        {message.kind === 'PHOTO' && message.photo ? (
          <Pressable
            accessibilityRole="imagebutton"
            accessibilityLabel={t('messages.photo')}
            onPress={() => setViewing(0)}
            testID={`message-photo-${message.id}`}
          >
            <Image
              source={message.photo.thumb}
              style={styles.photo}
              contentFit="cover"
              accessibilityIgnoresInvertColors
            />
          </Pressable>
        ) : null}
        {message.kind === 'PHOTO' && message.photo ? (
          <ImageViewer
            images={[{ uri: message.photo.full }]}
            index={viewing}
            onClose={() => setViewing(null)}
            testID={`message-viewer-${message.id}`}
          />
        ) : null}
        {message.kind === 'OFFER' && message.offer ? (
          <OfferCard offer={message.offer} context={context} onPrimary={mine} />
        ) : null}
      </View>
      <Text style={[TYPE.small, { color: palette.mutedForeground }]}>{meta}</Text>
      {message.warnings.length > 0 ? (
        <View style={styles.warningWrap}>
          <WarningBand warnings={message.warnings} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  link: { textDecorationLine: 'underline' },
  row: { gap: SPACE.xs, maxWidth: '85%' },
  mine: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  theirs: { alignSelf: 'flex-start', alignItems: 'flex-start' },
  bubble: { borderRadius: RADIUS.lg, paddingHorizontal: SPACE.md, paddingVertical: SPACE.sm },
  redacted: { fontStyle: 'italic' },
  photo: { width: 220, height: 220, borderRadius: RADIUS.md },
  system: { alignItems: 'center' },
  systemText: { textAlign: 'center' },
  offer: { gap: SPACE.sm, minWidth: 200 },
  actions: { gap: SPACE.sm },
  warning: { borderRadius: RADIUS.md, padding: SPACE.md, gap: SPACE.xs },
  warningWrap: { alignSelf: 'stretch' },
});
