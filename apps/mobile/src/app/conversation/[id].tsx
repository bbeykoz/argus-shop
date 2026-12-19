import Ionicons from '@expo/vector-icons/Ionicons';
import { localizedUrl } from '@argus/config';
import { formatDateTime, formatMoney } from '@argus/i18n';
import { Image } from 'expo-image';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Chip } from '../../components/chip';
import { MessageBubble, type BubbleContext } from '../../components/messaging/message-bubble';
import { Sheet } from '../../components/search-sheets';
import { Body, Button, Loading, Notice, TextField } from '../../components/ui';
import type { OfferView } from '../../lib/api/messaging-types';
import { env } from '../../lib/env';
import {
  counterpartName,
  deviceTimeZone,
  MESSAGE_MAX,
  QUICK_REPLIES,
  REPORT_REASONS,
  type ReportReason,
} from '../../lib/messaging';
import { useConversation, type ConversationState } from '../../lib/use-conversation';
import { MIN_TOUCH, RADIUS, SPACE, TYPE, usePalette } from '../../theme';

/**
 * Sohbet ekranı (ADR-0073): ilan şeridi, iletiler, hazır cevaplar, metin, fotoğraf ve teklif.
 * Kabul edilen teklifte alıcı Güvenli Öde sayfasına (şimdilik uygulama içi tarayıcı) geçer.
 */
export default function ConversationScreen() {
  const { t } = useTranslation();
  const palette = usePalette();
  const params = useLocalSearchParams();
  const id = typeof params.id === 'string' ? params.id : '';
  const chat = useConversation(id);
  const timeZone = useMemo(deviceTimeZone, []);
  const [text, setText] = useState('');
  const [offerOpen, setOfferOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const list = useRef<FlatList>(null);
  const count = chat.messages.length;

  useEffect(() => {
    if (count > 0) list.current?.scrollToEnd({ animated: false });
  }, [count]);

  const { load, detail } = chat;
  const title = detail ? (counterpartName(detail.counterpart) ?? t('messages.deletedUser')) : '';

  if (load.status === 'loading') return <Loading />;
  if (load.status === 'error') {
    return (
      <View style={[styles.flex, styles.pad, { backgroundColor: palette.background }]}>
        <Notice tone="error" testID="conversation-error">
          {load.notFound ? t('messages.notFound') : load.message}
        </Notice>
      </View>
    );
  }
  const conversation = load.detail;
  const blocked = conversation.blockedByMe || conversation.blockedByThem;
  const canSend = !blocked && conversation.counterpart.available;
  const offersEnabled =
    conversation.offersEnabled && canSend && conversation.listing?.status === 'ACTIVE';

  const context: BubbleContext = {
    locale: chat.locale,
    timeZone,
    buyer: conversation.side === 'BUYER',
    busy: chat.busy !== null,
    onRespond: (offer, response) => void chat.respond(offer, response),
    onCounter: () => openOffer(),
    onCheckout: (offer: OfferView) =>
      void openBrowserAsync(
        localizedUrl(env.siteUrls[conversation.market], chat.locale, 'checkout', undefined, {
          offerId: offer.id,
        }),
      ),
  };

  const openOffer = () => {
    chat.clearError();
    setOfferOpen(true);
  };

  const send = async (value: string) => {
    if (await chat.send(value)) setText('');
  };

  const attach = () =>
    Alert.alert(t('messages.attach'), undefined, [
      { text: t('messages.camera'), onPress: () => void chat.sendPhoto('camera') },
      { text: t('messages.library'), onPress: () => void chat.sendPhoto('library') },
      { text: t('messages.cancel'), style: 'cancel' },
    ]);

  const presence = chat.typingNow
    ? t('messages.typing')
    : chat.presence?.online
      ? t('messages.online')
      : chat.presence?.lastSeenAt
        ? t('messages.lastSeen', {
            time: formatDateTime(new Date(chat.presence.lastSeenAt), chat.locale, timeZone),
          })
        : null;

  return (
    <SafeAreaView
      style={[styles.flex, { backgroundColor: palette.background }]}
      edges={['bottom', 'left', 'right']}
      testID="conversation-screen"
    >
      <Stack.Screen options={{ title }} />
      <ListingStrip chat={chat} presence={presence} onOptions={() => setOptionsOpen(true)} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 64 : 0}
      >
        <FlatList
          ref={list}
          data={chat.messages}
          keyExtractor={(message) => message.id}
          contentContainerStyle={styles.messages}
          renderItem={({ item }) => (
            <MessageBubble message={item} context={context} seen={item.id === chat.seenId} />
          )}
          ListHeaderComponent={
            <View style={styles.headerNotes}>
              {chat.realtimeStatus === 'off' ? (
                <Notice tone="info" testID="realtime-off">
                  {t('messages.realtimeOff')}
                </Notice>
              ) : null}
              {!conversation.offersEnabled ? (
                <Notice tone="info" testID="cross-market">
                  {t('messages.crossMarket')}
                </Notice>
              ) : null}
              {chat.hasOlder ? (
                <Button
                  label={t('messages.older')}
                  variant="link"
                  onPress={() => void chat.loadOlder()}
                  busy={chat.busy === 'older'}
                  testID="messages-older"
                />
              ) : null}
            </View>
          }
          testID="messages-list"
        />
        {chat.error ? (
          <View style={styles.padX}>
            <Notice tone="error" testID="conversation-message">
              {chat.error}
            </Notice>
          </View>
        ) : null}
        {chat.busy === 'photo' ? (
          <View style={styles.padX}>
            <Body muted>{t('messages.uploading')}</Body>
          </View>
        ) : null}
        {blocked ? (
          <View style={styles.pad}>
            <Notice tone="warning" testID="conversation-blocked">
              {conversation.blockedByMe ? t('messages.blockedByMe') : t('messages.blockedByThem')}
            </Notice>
          </View>
        ) : canSend ? (
          <View style={[styles.composer, { borderTopColor: palette.border }]}>
            {text === '' ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.quick}
                accessibilityLabel={t('messages.quickTitle')}
                keyboardShouldPersistTaps="handled"
              >
                {QUICK_REPLIES[conversation.side].map((key) => {
                  const reply = t(`messages.quick.${key}`);
                  return (
                    <Chip
                      key={key}
                      label={reply}
                      active={false}
                      onPress={() => void send(reply)}
                      testID={`quick-${key}`}
                    />
                  );
                })}
              </ScrollView>
            ) : null}
            <View style={styles.inputRow}>
              <IconButton
                icon="camera-outline"
                label={t('messages.attach')}
                onPress={attach}
                disabled={chat.busy !== null}
                testID="composer-attach"
              />
              {offersEnabled ? (
                <IconButton
                  icon="pricetag-outline"
                  label={t('messages.offerTitle')}
                  onPress={openOffer}
                  disabled={chat.busy !== null}
                  testID="composer-offer"
                />
              ) : null}
              <TextInput
                value={text}
                onChangeText={(value) => {
                  setText(value);
                  if (value) chat.typing();
                }}
                placeholder={t('messages.placeholder')}
                placeholderTextColor={palette.mutedForeground}
                accessibilityLabel={t('messages.placeholder')}
                maxLength={MESSAGE_MAX}
                multiline
                style={[
                  TYPE.body,
                  styles.input,
                  { color: palette.foreground, borderColor: palette.input },
                ]}
                testID="composer-input"
              />
              <IconButton
                icon="send"
                label={t('messages.send')}
                onPress={() => void send(text)}
                disabled={chat.busy !== null || text.trim() === ''}
                testID="composer-send"
              />
            </View>
          </View>
        ) : null}
      </KeyboardAvoidingView>
      <OfferSheet visible={offerOpen} chat={chat} onClose={() => setOfferOpen(false)} />
      <OptionsSheet visible={optionsOpen} chat={chat} onClose={() => setOptionsOpen(false)} />
    </SafeAreaView>
  );
}

function ListingStrip({
  chat,
  presence,
  onOptions,
}: {
  readonly chat: ConversationState;
  readonly presence: string | null;
  readonly onOptions: () => void;
}) {
  const { t } = useTranslation();
  const palette = usePalette();
  const listing = chat.detail?.listing ?? null;
  const price = listing?.price ? formatMoney(listing.price, chat.locale) : null;
  return (
    <View
      style={[styles.strip, { backgroundColor: palette.card, borderBottomColor: palette.border }]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={listing ? listing.title : t('messages.listingGone')}
        disabled={!listing}
        onPress={() =>
          listing && router.push({ pathname: '/listing/[id]', params: { id: listing.id } })
        }
        style={styles.stripMain}
        testID="conversation-listing"
      >
        <View style={[styles.stripCover, { backgroundColor: palette.muted }]}>
          {listing?.cover ? (
            <Image
              source={listing.cover}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              accessibilityIgnoresInvertColors
            />
          ) : null}
        </View>
        <View style={styles.flex}>
          <Text style={[TYPE.label, { color: palette.foreground }]} numberOfLines={1}>
            {listing ? listing.title : t('messages.listingGone')}
          </Text>
          {price ? <Text style={[TYPE.small, { color: palette.foreground }]}>{price}</Text> : null}
          {presence ? (
            <Text
              style={[TYPE.small, { color: palette.mutedForeground }]}
              accessibilityLiveRegion="polite"
              testID="conversation-presence"
            >
              {presence}
            </Text>
          ) : null}
        </View>
      </Pressable>
      <IconButton
        icon="ellipsis-horizontal"
        label={t('messages.options')}
        onPress={onOptions}
        testID="conversation-options"
      />
    </View>
  );
}

function IconButton({
  icon,
  label,
  onPress,
  disabled = false,
  testID,
}: {
  readonly icon: 'camera-outline' | 'pricetag-outline' | 'send' | 'ellipsis-horizontal';
  readonly label: string;
  readonly onPress: () => void;
  readonly disabled?: boolean;
  readonly testID: string;
}) {
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      style={[styles.iconButton, { opacity: disabled ? 0.4 : 1 }]}
      testID={testID}
    >
      <Ionicons name={icon} size={24} color={palette.primary} />
    </Pressable>
  );
}

function OfferSheet({
  visible,
  chat,
  onClose,
}: {
  readonly visible: boolean;
  readonly chat: ConversationState;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation();
  const [amount, setAmount] = useState('');
  const submit = async () => {
    if (await chat.makeOffer(amount)) {
      setAmount('');
      onClose();
    }
  };
  return (
    <Sheet
      visible={visible}
      title={t('messages.offerTitle')}
      onClose={onClose}
      testID="offer-sheet"
    >
      <TextField
        label={t('messages.offerAmount')}
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        error={chat.error ?? undefined}
        testID="offer-amount"
      />
      <Button
        label={t('messages.offerSubmit')}
        onPress={() => void submit()}
        busy={chat.busy === 'offer'}
        testID="offer-submit"
      />
    </Sheet>
  );
}

function OptionsSheet({
  visible,
  chat,
  onClose,
}: {
  readonly visible: boolean;
  readonly chat: ConversationState;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [sending, setSending] = useState(false);
  const detail = chat.detail;
  if (!detail) return null;

  const report = async () => {
    if (!reason) return;
    setSending(true);
    const error = await chat.report(reason, note);
    setSending(false);
    setResult(error ? { ok: false, text: error } : { ok: true, text: t('messages.reported') });
    if (!error) {
      setReason(null);
      setNote('');
    }
  };

  const toggleBlock = () => {
    if (detail.blockedByMe) {
      void chat.setBlocked(false).then((ok) => ok && onClose());
      return;
    }
    Alert.alert(t('messages.block'), t('messages.blockConfirm'), [
      { text: t('messages.cancel'), style: 'cancel' },
      {
        text: t('messages.block'),
        style: 'destructive',
        onPress: () => void chat.setBlocked(true).then((ok) => ok && onClose()),
      },
    ]);
  };

  return (
    <Sheet
      visible={visible}
      title={t('messages.options')}
      onClose={onClose}
      testID="conversation-options-sheet"
    >
      {detail.listing ? (
        <Button
          label={t('messages.openListing')}
          variant="secondary"
          onPress={() => {
            onClose();
            router.push({ pathname: '/listing/[id]', params: { id: detail.listing!.id } });
          }}
          testID="options-listing"
        />
      ) : null}
      <Button
        label={detail.blockedByMe ? t('messages.unblock') : t('messages.block')}
        variant={detail.blockedByMe ? 'secondary' : 'danger'}
        onPress={toggleBlock}
        testID="options-block"
      />
      <Body>{t('messages.reportTitle')}</Body>
      <View style={styles.reasons}>
        {REPORT_REASONS.map((value) => (
          <Chip
            key={value}
            label={t(`messages.reasons.${value}`)}
            active={reason === value}
            onPress={() => setReason(value)}
            testID={`report-reason-${value}`}
          />
        ))}
      </View>
      <TextField
        label={t('messages.reportNote')}
        value={note}
        onChangeText={setNote}
        multiline
        maxLength={1000}
        testID="report-note"
      />
      {result ? (
        <Notice tone={result.ok ? 'success' : 'error'} testID="report-result">
          {result.text}
        </Notice>
      ) : null}
      <Button
        label={t('messages.reportSend')}
        onPress={() => void report()}
        disabled={!reason}
        busy={sending}
        testID="report-send"
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pad: { padding: SPACE.lg },
  padX: { paddingHorizontal: SPACE.lg, paddingBottom: SPACE.sm },
  messages: { padding: SPACE.lg, gap: SPACE.md },
  headerNotes: { gap: SPACE.sm },
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.sm,
    paddingHorizontal: SPACE.md,
    paddingVertical: SPACE.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  stripMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: SPACE.md },
  stripCover: { width: 44, height: 44, borderRadius: RADIUS.sm, overflow: 'hidden' },
  composer: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: SPACE.sm, gap: SPACE.sm },
  quick: { gap: SPACE.sm, paddingHorizontal: SPACE.md },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: SPACE.xs,
    paddingHorizontal: SPACE.sm,
  },
  input: {
    flex: 1,
    maxHeight: 120,
    minHeight: MIN_TOUCH,
    borderWidth: 1,
    borderRadius: RADIUS.lg,
    paddingHorizontal: SPACE.md,
    paddingVertical: SPACE.sm,
  },
  iconButton: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reasons: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm },
});
