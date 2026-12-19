import { formatDateTime } from '@argus/i18n';
import type { Locale, Market } from '@argus/types';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ConversationSummary } from '../../lib/api/messaging-types';
import { counterpartName } from '../../lib/messaging';
import { MIN_TOUCH, RADIUS, SPACE, TYPE, usePalette } from '../../theme';

/** Gelen kutusu satırı: ilan kapağı, karşı taraf, ilan başlığı, son ileti, okunmamış sayısı. */
export function ConversationRow({
  item,
  market,
  locale,
  timeZone,
  onPress,
}: {
  readonly item: ConversationSummary;
  readonly market: Market;
  readonly locale: Locale;
  readonly timeZone: string;
  readonly onPress: () => void;
}) {
  const { t } = useTranslation();
  const palette = usePalette();
  const name = counterpartName(item.counterpart) ?? t('messages.deletedUser');
  const listingTitle = item.listing?.title ?? t('messages.listingGone');
  const body =
    item.lastKind === 'PHOTO'
      ? t('messages.photo')
      : item.lastKind === 'OFFER'
        ? t('messages.offer')
        : item.lastKind === 'SYSTEM'
          ? t('messages.offerUpdate')
          : item.lastPreview;
  const preview = item.lastFromMe ? `${t('messages.you')}${body}` : body;
  const time = formatDateTime(new Date(item.lastMessageAt), locale, timeZone);
  const unread = item.unread > 0;
  const otherMarket = item.listing && item.listing.market !== market;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${listingTitle}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: pressed ? palette.muted : palette.card, borderColor: palette.border },
      ]}
      testID={`conversation-${item.id}`}
    >
      <View style={[styles.cover, { backgroundColor: palette.muted }]}>
        {item.listing?.cover ? (
          <Image
            source={item.listing.cover}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            recyclingKey={item.id}
            accessibilityIgnoresInvertColors
          />
        ) : null}
      </View>
      <View style={styles.text}>
        <View style={styles.line}>
          <Text style={[TYPE.label, styles.flex, { color: palette.foreground }]} numberOfLines={1}>
            {name}
          </Text>
          <Text style={[TYPE.small, { color: palette.mutedForeground }]}>{time}</Text>
        </View>
        <Text style={[TYPE.small, { color: palette.mutedForeground }]} numberOfLines={1}>
          {otherMarket ? `${listingTitle} · ${t('messages.otherMarket')}` : listingTitle}
        </Text>
        <View style={styles.line}>
          <Text
            style={[
              TYPE.small,
              styles.flex,
              { color: palette.foreground, fontWeight: unread ? '600' : '400' },
            ]}
            numberOfLines={1}
          >
            {preview}
          </Text>
          {unread ? (
            <View
              style={[styles.badge, { backgroundColor: palette.accent }]}
              testID={`conversation-unread-${item.id}`}
            >
              <Text style={[TYPE.small, { color: palette.accentForeground }]}>
                {t('messages.unread', { count: item.unread })}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: SPACE.md,
    padding: SPACE.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: MIN_TOUCH,
  },
  cover: { width: 56, height: 56, borderRadius: RADIUS.md, overflow: 'hidden' },
  text: { flex: 1, gap: 2 },
  line: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm },
  flex: { flex: 1 },
  badge: { borderRadius: RADIUS.full, paddingHorizontal: SPACE.sm },
});
