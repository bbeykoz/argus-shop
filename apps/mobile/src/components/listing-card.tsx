import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ListingCard } from '../lib/api/listing-types';
import { placeText, priceText } from '../lib/format';
import { usePreferences } from '../lib/preferences';
import { RADIUS, SPACE, TYPE, usePalette } from '../theme';
import { DeliveryBadge } from './delivery-badge';
import { FavoriteButton } from './favorite-button';

/** Izgara kartı: kapak, fiyat, başlık, yer, Güvenli Öde rozeti, kalp. */
export function ListingCardView({ card }: { readonly card: ListingCard }) {
  const { t } = useTranslation();
  const palette = usePalette();
  const { locale } = usePreferences();
  const price = priceText(card.price, locale);
  const place = placeText(card.place);
  const framed = card.highlights?.frame;
  // Fotoğrafsız oyun ilanında oyunun afişi (web ile aynı kural).
  const cover = card.cover ?? card.game?.imageUrl ?? null;

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={[card.title, price, place].filter(Boolean).join(', ')}
      onPress={() => router.push({ pathname: '/listing/[id]', params: { id: card.id } })}
      testID={`listing-card-${card.id}`}
      style={[
        styles.card,
        {
          backgroundColor: palette.card,
          borderColor: framed ? palette.accent : palette.border,
          borderWidth: framed ? 2 : 1,
        },
      ]}
    >
      <View style={[styles.cover, { backgroundColor: palette.muted }]}>
        {cover ? (
          <Image
            source={cover}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={150}
            recyclingKey={card.id}
            accessibilityIgnoresInvertColors
          />
        ) : card.game ? (
          <Text
            style={[TYPE.label, styles.game, { color: palette.mutedForeground }]}
            numberOfLines={3}
          >
            {card.game.name}
          </Text>
        ) : null}
        <View style={styles.heart}>
          <FavoriteButton listingId={card.id} />
        </View>
        {card.highlights?.urgent ? (
          <Text
            style={[
              styles.badge,
              TYPE.small,
              { backgroundColor: palette.danger, color: palette.card },
            ]}
          >
            {t('listing.urgent')}
          </Text>
        ) : null}
      </View>
      <View style={styles.body}>
        {price ? (
          <Text style={[TYPE.label, { color: palette.accent }]} numberOfLines={1}>
            {price}
          </Text>
        ) : null}
        <Text
          style={[TYPE.small, { color: palette.foreground }, card.highlights?.bold && styles.bold]}
          numberOfLines={2}
        >
          {card.title}
        </Text>
        {place ? (
          <Text style={[TYPE.small, { color: palette.mutedForeground }]} numberOfLines={1}>
            {place}
          </Text>
        ) : null}
        {card.deliveryTime ? <DeliveryBadge time={card.deliveryTime} /> : null}
        {card.safePayment ? (
          <Text style={[TYPE.small, styles.safe, { color: palette.trust }]} numberOfLines={1}>
            {t('listing.safePay')}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, borderRadius: RADIUS.md, overflow: 'hidden' },
  cover: { aspectRatio: 1, width: '100%' },
  game: { margin: 'auto', padding: SPACE.sm, textAlign: 'center' },
  heart: { position: 'absolute', top: SPACE.xs, right: SPACE.xs },
  badge: {
    position: 'absolute',
    left: SPACE.xs,
    bottom: SPACE.xs,
    paddingHorizontal: SPACE.sm,
    borderRadius: RADIUS.sm,
    overflow: 'hidden',
  },
  body: { padding: SPACE.sm, gap: 2 },
  bold: { fontWeight: '700' },
  safe: { fontWeight: '600' },
});
