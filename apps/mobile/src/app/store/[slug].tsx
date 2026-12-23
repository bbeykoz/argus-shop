import { decodeId, isStoreSlug } from '@argus/types';
import { Image } from 'expo-image';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { ListingGrid } from '../../components/listing-grid';
import { Body, Button, Card, Heading, Loading, Notice, Title } from '../../components/ui';
import type { PublicStore } from '../../lib/api/profile-types';
import { dateText } from '../../lib/format';
import { usePreferences } from '../../lib/preferences';
import { useSession } from '../../lib/session';
import { useSellerListings } from '../../lib/use-seller-listings';
import { RADIUS, SPACE } from '../../theme';

type Load =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly store: PublicStore }
  | { readonly status: 'error'; readonly message: string; readonly notFound: boolean };

const STORE_CATEGORIES = new Set(['vehicles', 'realEstate', 'digital']);

/** Kurumsal mağaza sayfası (ADR-0057): kapak, logo, tanıtım ve mağazanın ilanları. */
export default function StoreScreen() {
  const { t } = useTranslation();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { api } = useSession();
  const { locale } = usePreferences();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const listings = useSellerListings(load.status === 'ready' ? load.store.sellerId : null);

  const fetchStore = useCallback(async () => {
    // Geçersiz adres API'ye gitmez.
    if (!isStoreSlug(slug)) {
      setLoad({ status: 'error', message: t('store.notFound'), notFound: true });
      return;
    }
    setLoad({ status: 'loading' });
    const result = await api.request<PublicStore>(`/v1/stores/${slug}`, { auth: false });
    setLoad(
      result.ok
        ? { status: 'ready', store: result.data }
        : { status: 'error', message: result.error.message, notFound: result.error.status === 404 },
    );
  }, [api, slug, t]);

  useEffect(() => {
    void fetchStore();
  }, [fetchStore, locale]);

  if (load.status === 'loading') return <Loading />;
  if (load.status === 'error') {
    return (
      <View style={styles.center}>
        <Notice tone="error" testID="store-error">
          {load.notFound ? t('store.notFound') : load.message}
        </Notice>
        {load.notFound ? null : (
          <Button label={t('states.retry')} variant="secondary" onPress={() => void fetchStore()} />
        )}
      </View>
    );
  }

  const { store } = load;
  const market = decodeId(store.sellerId)?.market ?? 'TR';
  const categories = store.categories
    .filter((key) => STORE_CATEGORIES.has(key))
    .map((key) => t(`store.categories.${key}`));
  const header = (
    <View style={styles.header}>
      {store.coverUrl ? (
        <Image
          source={{ uri: store.coverUrl }}
          style={styles.cover}
          contentFit="cover"
          accessibilityIgnoresInvertColors
        />
      ) : null}
      <Card>
        <View style={styles.identity}>
          {store.logoUrl ? (
            <Image
              source={{ uri: store.logoUrl }}
              style={styles.logo}
              accessibilityIgnoresInvertColors
            />
          ) : null}
          <View style={styles.flex}>
            <Title>{store.name}</Title>
            <Body muted>
              {[store.city, t('store.since', { date: dateText(store.since, locale, market) })]
                .filter(Boolean)
                .join(' · ')}
            </Body>
          </View>
        </View>
        {categories.length > 0 ? (
          <Body muted testID="store-categories">
            {categories.join(' · ')}
          </Body>
        ) : null}
        {store.about ? <Body>{store.about}</Body> : null}
      </Card>
      <Button
        label={t('store.sellerProfile')}
        variant="secondary"
        onPress={() => router.push({ pathname: '/user/[id]', params: { id: store.sellerId } })}
        testID="store-seller"
      />
      <Heading>{t('store.listings')}</Heading>
    </View>
  );

  return (
    <>
      <Stack.Screen options={{ title: store.name }} />
      <ListingGrid
        testID="store-screen"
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
  cover: { width: '100%', aspectRatio: 3, borderRadius: RADIUS.lg },
  identity: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md },
  logo: { width: 56, height: 56, borderRadius: RADIUS.md },
  flex: { flex: 1 },
});
