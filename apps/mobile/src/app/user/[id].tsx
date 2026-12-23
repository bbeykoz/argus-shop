import { decodeId } from '@argus/types';
import { Image } from 'expo-image';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { ListingGrid } from '../../components/listing-grid';
import { Body, Button, Card, Heading, Loading, Notice, Title } from '../../components/ui';
import type { PublicProfile } from '../../lib/api/profile-types';
import { dateText, ratingText } from '../../lib/format';
import { usePreferences } from '../../lib/preferences';
import { useSession } from '../../lib/session';
import { useSellerListings } from '../../lib/use-seller-listings';
import { RADIUS, SPACE, TYPE, usePalette } from '../../theme';

type Load =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly profile: PublicProfile }
  | { readonly status: 'error'; readonly message: string; readonly notFound: boolean };

/** Satıcı profili: güven puanı, rozetler, puan, mağaza bağlantısı ve yayındaki ilanları. */
export default function UserProfileScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api } = useSession();
  const { locale } = usePreferences();
  const palette = usePalette();
  const valid = Boolean(id && decodeId(id));
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const listings = useSellerListings(load.status === 'ready' ? load.profile.id : null);

  const fetchProfile = useCallback(async () => {
    if (!valid) {
      setLoad({ status: 'error', message: t('profile.notFound'), notFound: true });
      return;
    }
    setLoad({ status: 'loading' });
    const result = await api.request<PublicProfile>(`/v1/users/${encodeURIComponent(id)}`, {
      auth: false,
    });
    setLoad(
      result.ok
        ? { status: 'ready', profile: result.data }
        : { status: 'error', message: result.error.message, notFound: result.error.status === 404 },
    );
  }, [api, id, t, valid]);

  useEffect(() => {
    void fetchProfile();
  }, [fetchProfile, locale]);

  if (load.status === 'loading') return <Loading />;
  if (load.status === 'error') {
    return (
      <View style={styles.center}>
        <Notice tone="error" testID="profile-error">
          {load.notFound ? t('profile.notFound') : load.message}
        </Notice>
        {load.notFound ? null : (
          <Button
            label={t('states.retry')}
            variant="secondary"
            onPress={() => void fetchProfile()}
          />
        )}
      </View>
    );
  }

  const { profile } = load;
  // Satıcının marketinin saat dilimi (profil diğer marketten görüntülenebilir).
  const market = decodeId(profile.id)?.market ?? 'TR';
  const { stats, presence } = profile;
  const header = (
    <View style={styles.header}>
      <Card>
        <View style={styles.identity}>
          {profile.avatarUrl ? (
            <Image
              source={{ uri: profile.avatarUrl }}
              style={styles.avatar}
              accessibilityIgnoresInvertColors
            />
          ) : null}
          <View style={styles.flex}>
            <Title>{profile.displayName}</Title>
            {profile.type === 'BUSINESS' ? <Body muted>{t('profile.business')}</Body> : null}
          </View>
          <View
            style={[styles.trust, { backgroundColor: palette.muted }]}
            accessibilityLabel={`${t('profile.trustScore')}: ${profile.trustScore}`}
          >
            <Text style={[TYPE.title, { color: palette.foreground }]} testID="profile-trust">
              {profile.trustScore}
            </Text>
            <Text style={[TYPE.small, { color: palette.mutedForeground }]}>
              {t('profile.trustScore')}
            </Text>
          </View>
        </View>
        {presence ? (
          <Body muted testID="profile-presence">
            {presence.online
              ? t('profile.online')
              : presence.lastSeenAt
                ? t('profile.lastSeen', { time: dateText(presence.lastSeenAt, locale, market) })
                : t('profile.offline')}
          </Body>
        ) : null}
        <Body muted>
          {t('profile.memberSince', { date: dateText(profile.memberSince, locale, market) })}
        </Body>
        {stats.rating !== null ? (
          <Body testID="profile-rating">
            {t('profile.rating', {
              rating: ratingText(stats.rating, locale),
              count: stats.reviewCount,
            })}
          </Body>
        ) : null}
        <Body muted>
          {t('profile.completedSales', { count: stats.completedSales, days: stats.windowDays })}
        </Body>
        {profile.bio ? <Body>{profile.bio}</Body> : null}
        {profile.badges.length > 0 ? (
          <Body muted testID="profile-badges">
            {profile.badges.map((badge) => t(`profile:badges.${badge}`)).join(' · ')}
          </Body>
        ) : null}
      </Card>
      {profile.store ? (
        <Button
          label={t('profile.store', { name: profile.store.name })}
          variant="secondary"
          onPress={() =>
            router.push({ pathname: '/store/[slug]', params: { slug: profile.store!.slug } })
          }
          testID="profile-store"
        />
      ) : null}
      <Heading>{t('profile.listings')}</Heading>
    </View>
  );

  return (
    <>
      <Stack.Screen options={{ title: profile.displayName }} />
      <ListingGrid
        testID="profile-screen"
        header={header}
        items={listings.items}
        loading={listings.status === 'loading' || listings.status === 'idle'}
        loadingMore={listings.status === 'loadingMore'}
        refreshing={listings.status === 'refreshing'}
        error={listings.error}
        emptyText={t('profile.noListings')}
        onRefresh={listings.refresh}
        onEndReached={listings.more}
        onRetry={listings.refresh}
      />
    </>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, padding: SPACE.lg, gap: SPACE.md, justifyContent: 'center' },
  header: { gap: SPACE.md },
  identity: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md },
  avatar: { width: 64, height: 64, borderRadius: 32 },
  flex: { flex: 1 },
  trust: { alignItems: 'center', borderRadius: RADIUS.md, padding: SPACE.sm },
});
