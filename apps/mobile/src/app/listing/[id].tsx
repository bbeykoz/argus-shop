import { getMarketConfig } from '@argus/config';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FlatList,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AddToCart } from '../../components/cart/add-to-cart';
import { DeliveryBadge } from '../../components/delivery-badge';
import { FavoriteButton } from '../../components/favorite-button';
import { ImageViewer } from '../../components/image-viewer';
import { ListingQuestions } from '../../components/listing-questions';
import { canContact, ContactSeller } from '../../components/messaging/contact-seller';
import { ListingCardView } from '../../components/listing-card';
import { Body, Button, Card, Heading, Loading, Notice, Title } from '../../components/ui';
import type { Market } from '@argus/types';
import type { ListingCard, PhotoView, PublicListing } from '../../lib/api/listing-types';
import type { Me } from '../../lib/api/types';
import { canSafePay, listingFulfillments } from '../../lib/checkout';
import { detailTiles } from '../../lib/digital';
import { env, listingUrl } from '../../lib/env';
import { useFavorites } from '../../lib/favorites';
import { attributeText, dateText, droppedFrom, priceText, ratingText } from '../../lib/format';
import { photoSources } from '../../lib/photos';
import { usePreferences } from '../../lib/preferences';
import { useRecentlyViewed } from '../../lib/recently-viewed';
import { useSession } from '../../lib/session';
import { isBlocked } from '@argus/types';
import { RADIUS, SPACE, TYPE, usePalette } from '../../theme';

type Load =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly listing: PublicListing }
  | { readonly status: 'error'; readonly message: string; readonly notFound: boolean };

/** İlan ayrıntısı: ileti, Güvenli Öde ile satın alma (ADR-0076), paylaşma ve favori. */
export default function ListingScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api } = useSession();
  const { locale } = usePreferences();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [similar, setSimilar] = useState<readonly ListingCard[]>([]);
  const { record } = useRecentlyViewed();

  const fetchListing = useCallback(async () => {
    setLoad({ status: 'loading' });
    const [result, related] = await Promise.all([
      api.request<PublicListing>(`/v1/listings/${encodeURIComponent(id)}`, { auth: false }),
      api.request<ListingCard[]>(`/v1/listings/${encodeURIComponent(id)}/similar`, { auth: false }),
    ]);
    setLoad(
      result.ok
        ? { status: 'ready', listing: result.data }
        : { status: 'error', message: result.error.message, notFound: result.error.status === 404 },
    );
    setSimilar(related.ok ? related.data : []);
    // Son gezilenler (cihazda, ADR-0091): yalnızca yayında veya satılmış ilan.
    if (result.ok) record(result.data);
  }, [api, id, record]);

  useEffect(() => {
    void fetchListing();
  }, [fetchListing, locale]);

  if (load.status === 'loading') return <Loading />;
  if (load.status === 'error') {
    return (
      <SafeAreaView style={styles.center} edges={['bottom']}>
        <Notice tone="error" testID="listing-error">
          {load.notFound ? t('listing.notFound') : load.message}
        </Notice>
        {load.notFound ? null : (
          <Button
            label={t('states.retry')}
            variant="secondary"
            onPress={() => void fetchListing()}
          />
        )}
      </SafeAreaView>
    );
  }
  return <ListingDetail listing={load.listing} similar={similar} />;
}

function ListingDetail({
  listing,
  similar,
}: {
  readonly listing: PublicListing;
  readonly similar: readonly ListingCard[];
}) {
  const { t } = useTranslation();
  const palette = usePalette();
  const { market, suggestedMarket, locale } = usePreferences();
  const favorites = useFavorites();
  const { me, status } = useSession();
  // Oturum yüklenirken ileti düğmesi gösterilmez (kendi ilanı mı, giriş gerekli mi bilinmiyor).
  const contact = status !== 'loading' && canContact(listing, me?.id ?? null);
  const current = market ?? suggestedMarket;
  const buy = buyOption(listing, current, status === 'loading' ? undefined : me);
  const price = priceText(listing.price, locale);
  const previous = droppedFrom(listing.price, listing.previousPrice);
  const url = listingUrl(env, current, locale, listing);
  const place = listing.location
    ? [listing.location.neighborhood, ...[...listing.location.path].reverse().map((p) => p.name)]
        .filter(Boolean)
        .join(', ')
    : null;

  useEffect(() => {
    favorites.check([listing.id, ...similar.map((card) => card.id)]);
  }, [favorites, listing.id, similar]);

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: palette.background }]} edges={['bottom']}>
      <Stack.Screen options={{ title: listing.category.path.at(-1)?.name ?? '' }} />
      <ScrollView contentContainerStyle={styles.content} testID="listing-screen">
        <Gallery photos={listing.photos} title={listing.title} />
        <View style={styles.padded}>
          {listing.status === 'ACTIVE' ? null : (
            <Notice tone="warning" testID="listing-inactive">
              {t('listing.inactive')}
            </Notice>
          )}
          <Title>{listing.title}</Title>
          {price ? (
            <View style={styles.priceRow}>
              <Text style={[TYPE.title, { color: palette.accent }]} testID="listing-price">
                {price}
              </Text>
              {previous ? (
                <Text
                  style={[TYPE.body, styles.strike, { color: palette.mutedForeground }]}
                  accessibilityLabel={t('listing.previousPrice', {
                    price: priceText(previous, locale),
                  })}
                >
                  {priceText(previous, locale)}
                </Text>
              ) : null}
            </View>
          ) : null}
          <View style={styles.badges}>
            {previous ? <Badge label={t('listing.priceDropped')} tone="accent" /> : null}
            {listing.safePayment ? <Badge label={t('listing.safePay')} tone="trust" /> : null}
            {listing.negotiable ? <Badge label={t('listing.negotiable')} tone="muted" /> : null}
            {listing.swap ? <Badge label={t('listing.swap')} tone="muted" /> : null}
          </View>
          {listing.deliveryTime ? <DeliveryBadge time={listing.deliveryTime} /> : null}
          {listing.status === 'ACTIVE' && typeof listing.digitalStock === 'number' ? (
            <Text
              style={[
                TYPE.label,
                { color: listing.digitalStock > 0 ? palette.trust : palette.danger },
              ]}
              testID="listing-digital-stock"
            >
              {t('listing.stock', { count: listing.digitalStock })}
            </Text>
          ) : null}
          {place ? (
            <Body muted testID="listing-place">
              {place}
            </Body>
          ) : null}
          {listing.category.listingType === 'DIGITAL' ? (
            <DetailTiles attributes={listing.attributes} />
          ) : listing.attributes.length > 0 ? (
            <Card>
              <Heading>{t('listing.details')}</Heading>
              {listing.attributes.map((attribute) => (
                <View key={attribute.key} style={styles.attribute}>
                  <Text style={[TYPE.small, styles.flex, { color: palette.mutedForeground }]}>
                    {attribute.name}
                  </Text>
                  <Text style={[TYPE.small, styles.value, { color: palette.foreground }]}>
                    {attributeText(attribute, locale, t)}
                  </Text>
                </View>
              ))}
            </Card>
          ) : null}
          <Card>
            <Heading>{t('listing.description')}</Heading>
            <Body testID="listing-description">{listing.description}</Body>
          </Card>
          <Card>
            <Heading>{t('listing.seller')}</Heading>
            <Button
              label={listing.seller.displayName}
              variant="link"
              onPress={() =>
                router.push({ pathname: '/user/[id]', params: { id: listing.seller.id } })
              }
              testID="listing-seller"
            />
            <Body muted>
              {[
                listing.seller.type === 'BUSINESS' ? t('listing.business') : null,
                t('listing.memberSince', {
                  date: dateText(listing.seller.memberSince, locale, current),
                }),
                typeof listing.seller.stats?.rating === 'number'
                  ? t('listing.rating', {
                      rating: ratingText(listing.seller.stats.rating, locale),
                      count: listing.seller.stats.reviewCount,
                    })
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Body>
            {listing.seller.store ? (
              <Button
                label={t('profile.store', { name: listing.seller.store.name })}
                variant="secondary"
                onPress={() =>
                  router.push({
                    pathname: '/store/[slug]',
                    params: { slug: listing.seller.store!.slug },
                  })
                }
                testID="listing-seller-store"
              />
            ) : null}
          </Card>
          {buy ? (
            <Button
              label={
                buy === 'DEPOSIT' ? t('orders.checkout.depositTitle') : t('orders.checkout.title')
              }
              onPress={() =>
                status === 'signedIn'
                  ? router.push({ pathname: '/checkout', params: { listing: listing.id } })
                  : router.push('/login')
              }
              testID="listing-buy"
            />
          ) : null}
          {buy === 'BUY' && listing.cartable && listing.stock?.max !== 0 ? (
            <AddToCart listingId={listing.id} max={listing.stock?.max ?? 1} />
          ) : null}
          {contact ? (
            // İleti düğmesi alt çubukta; ilanın sitedeki sayfası (Güvenli Öde, kapora) buradan.
            <Button
              label={t('listing.openOnSite')}
              variant="link"
              onPress={() => void openBrowserAsync(url)}
              testID="listing-open-site"
            />
          ) : null}
          {status === 'loading' ? null : <ListingQuestions listing={listing} market={current} />}
          {similar.length > 0 ? (
            <View style={styles.section}>
              <Heading>{t('listing.similar')}</Heading>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.strip}
              >
                {similar.map((card) => (
                  <View key={card.id} style={styles.similarCard}>
                    <ListingCardView card={card} />
                  </View>
                ))}
              </ScrollView>
            </View>
          ) : null}
        </View>
      </ScrollView>
      <View
        style={[styles.actions, { borderTopColor: palette.border, backgroundColor: palette.card }]}
      >
        <FavoriteButton listingId={listing.id} variant="plain" />
        <Button
          label={t('listing.share')}
          variant="secondary"
          onPress={() => void Share.share({ message: `${listing.title}\n${url}`, url })}
          testID="listing-share"
        />
        <View style={styles.flex}>
          {contact ? (
            <ContactSeller listing={listing} />
          ) : (
            <Button
              label={t('listing.openOnSite')}
              onPress={() => void openBrowserAsync(url)}
              testID="listing-open-site"
            />
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}

/**
 * Güvenli Öde düğmesi: satıcı istemiş, ödeme açık, teslim seçeneği var, kendi ilanı değil ve hesap
 * satın almaya kapalı değil. Oturum yoksa da gösterilir (giriş istenir); başka marketin hesabında
 * gösterilmez. Kapora kategorisinde "Kapora öde".
 */
function buyOption(
  listing: PublicListing,
  market: Market,
  me: Me | null | undefined,
): 'DEPOSIT' | 'BUY' | null {
  if (me === undefined) return null;
  const config = getMarketConfig(market);
  const allowed = canSafePay({
    safePayment: listing.safePayment,
    status: listing.status,
    paymentsEnabled: config.payments.enabled,
    listingMarket: market,
    viewerMarket: me?.market ?? market,
    isOwner: me?.id === listing.seller.id,
  });
  // Dijital stok bitti: sayfa "stokta yok" der, düğme çıkmaz.
  if (!allowed || listing.digitalStock === 0 || isBlocked(me?.status, 'buy')) return null;
  const fulfillments = listingFulfillments(listing, config);
  if (fulfillments.length === 0) return null;
  return fulfillments.includes('DEPOSIT') ? 'DEPOSIT' : 'BUY';
}

function Gallery({
  photos,
  title,
}: {
  readonly photos: readonly PhotoView[];
  readonly title: string;
}) {
  const { t } = useTranslation();
  const palette = usePalette();
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const [viewing, setViewing] = useState<number | null>(null);
  const onViewable = useCallback(
    ({ viewableItems }: { viewableItems: readonly { index?: number | null | undefined }[] }) => {
      const first = viewableItems[0];
      if (typeof first?.index === 'number') setIndex(first.index);
    },
    [],
  );

  if (photos.length === 0) {
    return <View style={[styles.photo, { width, backgroundColor: palette.muted }]} />;
  }
  return (
    <View>
      <FlatList
        data={photos}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        keyExtractor={(photo) => photo.id}
        onViewableItemsChanged={onViewable}
        viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
        testID="listing-gallery"
        renderItem={({ item, index: position }) => (
          <Pressable
            accessibilityRole="imagebutton"
            accessibilityHint={t('viewer.open')}
            onPress={() => setViewing(position)}
            testID={`listing-photo-${position}`}
          >
            <Image
              source={photoSources(item)}
              placeholder={{ uri: item.thumb }}
              style={[styles.photo, { width, backgroundColor: palette.muted }]}
              contentFit="contain"
              transition={150}
              accessibilityLabel={t('listing.photo', {
                title,
                index: position + 1,
                count: photos.length,
              })}
            />
          </Pressable>
        )}
      />
      <ImageViewer
        images={photos.map((photo) => ({ uri: photo.large }))}
        index={viewing}
        onClose={() => setViewing(null)}
        testID="listing-viewer"
      />
      {photos.length > 1 ? (
        <Text
          style={[
            TYPE.small,
            styles.counter,
            { backgroundColor: palette.foreground, color: palette.background },
          ]}
        >
          {t('listing.photoCounter', { index: index + 1, count: photos.length })}
        </Text>
      ) : null}
    </View>
  );
}

/** Dijital ilanın simgeli bilgi kutucukları (giydirme e3). */
function DetailTiles({ attributes }: { readonly attributes: PublicListing['attributes'] }) {
  const { t } = useTranslation();
  const palette = usePalette();
  const { locale } = usePreferences();
  const tiles = detailTiles(attributes);
  if (tiles.length === 0) return null;
  return (
    <View style={styles.tiles} testID="listing-tiles">
      {tiles.map(({ icon, attribute }) => (
        <View
          key={attribute.key}
          style={[styles.tile, { backgroundColor: palette.card, borderColor: palette.border }]}
          testID={`listing-tile-${attribute.key}`}
        >
          <Ionicons name={icon} size={20} color={palette.primary} />
          <View style={styles.flex}>
            <Text style={[TYPE.small, { color: palette.mutedForeground }]}>{attribute.name}</Text>
            <Text style={[TYPE.label, { color: palette.foreground }]}>
              {attributeText(attribute, locale, t)}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}

function Badge({
  label,
  tone,
}: {
  readonly label: string;
  readonly tone: 'trust' | 'accent' | 'muted';
}) {
  const palette = usePalette();
  const colors = {
    trust: { bg: palette.trustMuted, fg: palette.trust },
    accent: { bg: palette.accentMuted, fg: palette.accent },
    muted: { bg: palette.muted, fg: palette.foreground },
  }[tone];
  return (
    <Text style={[TYPE.small, styles.badge, { backgroundColor: colors.bg, color: colors.fg }]}>
      {label}
    </Text>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, padding: SPACE.lg, gap: SPACE.lg, justifyContent: 'center' },
  content: { paddingBottom: SPACE.xl },
  padded: { padding: SPACE.lg, gap: SPACE.lg },
  photo: { aspectRatio: 4 / 3 },
  counter: {
    position: 'absolute',
    right: SPACE.md,
    bottom: SPACE.md,
    paddingHorizontal: SPACE.sm,
    borderRadius: RADIUS.sm,
    overflow: 'hidden',
    opacity: 0.85,
  },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: SPACE.md, flexWrap: 'wrap' },
  strike: { textDecorationLine: 'line-through' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm },
  badge: {
    paddingHorizontal: SPACE.sm,
    paddingVertical: 2,
    borderRadius: RADIUS.sm,
    overflow: 'hidden',
  },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm },
  tile: {
    flexGrow: 1,
    flexBasis: '45%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.sm,
    padding: SPACE.md,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  attribute: { flexDirection: 'row', gap: SPACE.md },
  value: { flex: 1, textAlign: 'right', fontWeight: '600' },
  section: { gap: SPACE.sm },
  strip: { gap: SPACE.md },
  similarCard: { width: 150 },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.sm,
    padding: SPACE.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
