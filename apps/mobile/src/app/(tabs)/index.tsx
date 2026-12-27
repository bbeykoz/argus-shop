import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GameTile } from '../../components/game-tile';
import { ListingCardView } from '../../components/listing-card';
import { ListingGrid } from '../../components/listing-grid';
import { Button, Heading } from '../../components/ui';
import type { CategoryNode, GameItem, ListingCard } from '../../lib/api/listing-types';
import { categoryIcon, loadCategories } from '../../lib/catalog';
import { popularGames } from '../../lib/games';
import { usePreferences } from '../../lib/preferences';
import { useRecentlyViewed } from '../../lib/recently-viewed';
import { useGames } from '../../lib/use-games';
import { useSearch } from '../../lib/use-search';
import { useSession } from '../../lib/session';
import { MIN_TOUCH, RADIUS, SPACE, TYPE, usePalette } from '../../theme';

const NEWEST = { sort: 'newest' } as const;

/** Keşfet: arama kutusu, kök kategoriler, vitrin, popüler oyunlar ve yeni ilanlar (sonsuz kaydırma). */
export default function DiscoverTab() {
  const { t } = useTranslation();
  const { api } = useSession();
  const { market, locale, suggestedMarket } = usePreferences();
  const feed = useSearch(NEWEST);
  const { games, reload: reloadGames } = useGames();
  const [categories, setCategories] = useState<readonly CategoryNode[]>([]);
  const [showcase, setShowcase] = useState<readonly ListingCard[]>([]);

  const loadHeader = useCallback(async () => {
    const [tree, vitrin] = await Promise.all([
      loadCategories(api, market ?? suggestedMarket, locale),
      api.request<{ items: ListingCard[] }>('/v1/search/showcase', { auth: false }),
    ]);
    setCategories(tree ?? []);
    setShowcase(vitrin.ok ? vitrin.data.items : []);
  }, [api, market, suggestedMarket, locale]);

  useEffect(() => {
    void loadHeader();
  }, [loadHeader]);

  const header = (
    <View style={styles.header}>
      <SearchEntry />
      <NearbyEntry />
      {categories.length > 0 ? (
        <View style={styles.section}>
          <Heading>{t('discover.categories')}</Heading>
          <CategoryStrip categories={categories} />
        </View>
      ) : null}
      {showcase.length > 0 ? (
        <View style={styles.section} testID="discover-showcase">
          <Heading>{t('discover.showcase')}</Heading>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.strip}
          >
            {showcase.map((card) => (
              <View key={card.id} style={styles.showcaseCard}>
                <ListingCardView card={card} />
              </View>
            ))}
          </ScrollView>
        </View>
      ) : null}
      <GamesStrip games={popularGames(games)} />
      <RecentStrip />
      <Heading>{t('discover.newest')}</Heading>
    </View>
  );

  return (
    <ListingGrid
      testID="tab-screen-discover"
      items={feed.items}
      header={header}
      loading={feed.status === 'loading'}
      loadingMore={feed.status === 'loadingMore'}
      refreshing={feed.status === 'refreshing'}
      error={feed.error}
      emptyText={t('discover.empty')}
      onRefresh={() => {
        feed.refresh();
        void loadHeader();
        reloadGames();
      }}
      onEndReached={feed.loadMore}
      onRetry={feed.retry}
    />
  );
}

/** Popüler oyunlar ve Tüm Oyunlar düğmesi; oyun yoksa gösterilmez. */
function GamesStrip({ games }: { readonly games: readonly GameItem[] }) {
  const { t } = useTranslation();
  if (games.length === 0) return null;
  return (
    <View style={styles.section} testID="discover-games">
      <View style={styles.sectionHeader}>
        <Heading>{t('games.strip')}</Heading>
        <Button
          label={t('games.title')}
          variant="link"
          onPress={() => router.push('/games')}
          testID="discover-games-all"
        />
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.strip}
      >
        {games.map((game) => (
          <View key={game.value} style={styles.gameTile}>
            <GameTile game={game} />
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

/** Son gezilen ilanlar (cihazda, market başına); boşsa gösterilmez. */
function RecentStrip() {
  const { t } = useTranslation();
  const recent = useRecentlyViewed();
  if (recent.items.length === 0) return null;
  return (
    <View style={styles.section} testID="discover-recent">
      <View style={styles.sectionHeader}>
        <Heading>{t('recent.title')}</Heading>
        <Button
          label={t('recent.clear')}
          variant="link"
          onPress={recent.clear}
          testID="discover-recent-clear"
        />
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.strip}
      >
        {recent.items.map((card) => (
          <View key={card.id} style={styles.showcaseCard}>
            <ListingCardView card={card} />
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

function SearchEntry() {
  const { t } = useTranslation();
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole="search"
      accessibilityLabel={t('search.placeholder')}
      onPress={() => router.push('/search')}
      testID="discover-search"
      style={[styles.search, { backgroundColor: palette.card, borderColor: palette.input }]}
    >
      <Ionicons name="search-outline" size={20} color={palette.mutedForeground} />
      <Text style={[TYPE.body, { color: palette.mutedForeground }]}>{t('search.placeholder')}</Text>
    </Pressable>
  );
}

/** Yakınımdakiler: konum izni arama ekranında, bu dokunuşla istenir. */
function NearbyEntry() {
  const { t } = useTranslation();
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('discover.nearby')}
      onPress={() => router.push({ pathname: '/search', params: { nearby: '1' } })}
      testID="discover-nearby"
      style={[styles.nearby, { backgroundColor: palette.trustMuted }]}
    >
      <Ionicons name="location-outline" size={20} color={palette.trust} />
      <Text style={[TYPE.label, { color: palette.foreground }]}>{t('discover.nearby')}</Text>
    </Pressable>
  );
}

function CategoryStrip({ categories }: { readonly categories: readonly CategoryNode[] }) {
  const palette = usePalette();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.strip}
    >
      {categories.map((category) => (
        <Pressable
          key={category.id}
          accessibilityRole="button"
          accessibilityLabel={category.name}
          onPress={() => router.push({ pathname: '/category/[id]', params: { id: category.id } })}
          testID={`category-${category.key}`}
          style={styles.category}
        >
          <View style={[styles.categoryIcon, { backgroundColor: palette.trustMuted }]}>
            <Ionicons name={categoryIcon(category.icon)} size={26} color={palette.trust} />
          </View>
          <Text
            style={[TYPE.small, styles.categoryName, { color: palette.foreground }]}
            numberOfLines={2}
          >
            {category.name}
          </Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  header: { gap: SPACE.lg, paddingBottom: SPACE.sm },
  section: { gap: SPACE.sm },
  search: {
    minHeight: MIN_TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.sm,
    borderWidth: 1,
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACE.lg,
  },
  strip: { gap: SPACE.md },
  category: { width: 76, alignItems: 'center', gap: SPACE.xs },
  categoryIcon: {
    width: 56,
    height: 56,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryName: { textAlign: 'center' },
  showcaseCard: { width: 160 },
  gameTile: { width: 116 },
  nearby: {
    minHeight: MIN_TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.sm,
    paddingHorizontal: SPACE.lg,
    borderRadius: RADIUS.full,
    alignSelf: 'flex-start',
  },
});
