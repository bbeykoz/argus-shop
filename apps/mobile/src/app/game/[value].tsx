import { getMarketConfig } from '@argus/config';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Chip } from '../../components/chip';
import { GameArt } from '../../components/game-tile';
import { ListingGrid } from '../../components/listing-grid';
import { PromotedStrip } from '../../components/promoted-strip';
import { Button, Loading, Notice, Screen, Title } from '../../components/ui';
import type { CategoryNode } from '../../lib/api/listing-types';
import { loadCategories } from '../../lib/catalog';
import { DELIVERY, GAME, gameTypes, INSTANT, instantCount } from '../../lib/games';
import { usePreferences } from '../../lib/preferences';
import { filtersToParams, type SearchFilters } from '../../lib/search';
import { useSession } from '../../lib/session';
import { useGames } from '../../lib/use-games';
import { useFacetPreview, useSearch } from '../../lib/use-search';
import { RADIUS, SPACE, TYPE, usePalette } from '../../theme';

/** Oyun sayfası: afiş, sayılı tür çipleri ve oyunun ilanları (giydirme son2). */
export default function GameScreen() {
  const { t } = useTranslation();
  const { value } = useLocalSearchParams<{ value: string }>();
  const { api } = useSession();
  const { market, suggestedMarket, locale } = usePreferences();
  const [root, setRoot] = useState<CategoryNode | null | undefined>(undefined);
  const active = market ?? suggestedMarket;

  useEffect(() => {
    let live = true;
    const { digitalRoot } = getMarketConfig(active).ads;
    void loadCategories(api, active, locale).then((tree) => {
      if (live) setRoot(tree?.find((node) => node.key === digitalRoot) ?? null);
    });
    return () => {
      live = false;
    };
  }, [api, active, locale]);

  if (root === undefined) return <Loading />;
  if (!root) {
    return (
      <Screen>
        <Notice tone="error" testID="game-error">
          {t('states.error')}
        </Notice>
      </Screen>
    );
  }
  return <GameListings root={root} value={value} />;
}

function GameListings({ root, value }: { readonly root: CategoryNode; readonly value: string }) {
  const { t } = useTranslation();
  const palette = usePalette();
  const [type, setType] = useState<{ readonly id: string; readonly name: string } | null>(null);
  const [instant, setInstant] = useState(false);
  const [refreshes, setRefreshes] = useState(0);
  const { games, reload } = useGames();
  const known = games.find((item) => item.value === value);

  const filters = useMemo<SearchFilters>(
    () => ({
      category: type ?? { id: root.id, name: root.name },
      attributes: {
        [GAME]: { values: [value] },
        ...(instant ? { [DELIVERY]: { values: [INSTANT] } } : {}),
      },
      sort: 'newest',
    }),
    [type, root, value, instant],
  );
  const whole = useMemo<SearchFilters>(
    () => ({
      category: { id: root.id, name: root.name },
      attributes: { [GAME]: { values: [value] } },
    }),
    [root, value],
  );
  const search = useSearch(filters);
  // Oyun listesi gelmezse adı ilan kartlarından.
  const game = known ?? { value, name: search.items[0]?.game?.name ?? '', imageUrl: null };
  // Türlerin sayıları oyunun bütün ilanlarından gelir; tür seçilince değişmez.
  const summary = useFacetPreview(whole, true, refreshes);
  const types = gameTypes(root, summary?.facets.categories ?? [], {
    // Yasak bilgisi panelden değişir, API'den gelir; bilinmiyorsa hesap türü gösterilmez.
    accountsBanned: known?.accountsBanned ?? true,
    activeId: type?.id ?? null,
  });
  // Bazı türlerde teslim süzgeci yoktur: tür değişince süzgeç kapanır.
  const choose = (next: typeof type) => {
    setType(next);
    setInstant(false);
  };
  const quick = search.facets ? instantCount(search.facets.attributes) : null;

  const header = (
    <View style={styles.header}>
      <View style={styles.hero}>
        <View style={styles.poster}>
          <GameArt game={game} titled={false} />
        </View>
        <View style={styles.heroText}>
          <Title>{game.name}</Title>
          {summary ? (
            <Text style={[TYPE.body, { color: palette.mutedForeground }]} testID="game-total">
              {t('games.count', { count: summary.total })}
            </Text>
          ) : null}
          <Button
            label={t('search.filters.button')}
            variant="secondary"
            onPress={() => router.push({ pathname: '/search', params: filtersToParams(filters) })}
            testID="game-filters"
          />
        </View>
      </View>
      {types.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chips}
          accessibilityLabel={t('games.types')}
          testID="game-types"
        >
          <Chip
            label={t('games.allTypes', { count: summary?.total ?? 0 })}
            active={type === null}
            onPress={() => choose(null)}
            testID="game-type-all"
          />
          {types.map(({ id, name, count }) => (
            <Chip
              key={id}
              label={t('search.filters.count', { name, count })}
              active={type?.id === id}
              onPress={() => choose({ id, name })}
              testID={`game-type-${id}`}
            />
          ))}
        </ScrollView>
      ) : null}
      {quick !== null || instant ? (
        <View style={styles.chips}>
          <Chip
            label={
              quick === null
                ? t('games.instant')
                : t('search.filters.count', { name: t('games.instant'), count: quick })
            }
            active={instant}
            onPress={() => setInstant(!instant)}
            testID="game-instant"
          />
        </View>
      ) : null}
      <PromotedStrip cards={search.promoted} />
    </View>
  );

  return (
    <SafeAreaView
      style={[styles.flex, { backgroundColor: palette.background }]}
      edges={['bottom', 'left', 'right']}
    >
      <Stack.Screen options={{ title: game.name }} />
      <ListingGrid
        testID="game-screen"
        items={search.items}
        header={header}
        loading={search.status === 'loading'}
        loadingMore={search.status === 'loadingMore'}
        refreshing={search.status === 'refreshing'}
        error={search.error}
        emptyText={t('games.empty')}
        onRefresh={() => {
          search.refresh();
          reload();
          setRefreshes((n) => n + 1);
        }}
        onEndReached={search.loadMore}
        onRetry={search.retry}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { gap: SPACE.md },
  hero: { flexDirection: 'row', gap: SPACE.lg, alignItems: 'center' },
  poster: { width: 104, aspectRatio: 3 / 4, borderRadius: RADIUS.md, overflow: 'hidden' },
  heroText: { flex: 1, gap: SPACE.sm, alignItems: 'flex-start' },
  chips: { flexDirection: 'row', gap: SPACE.sm },
});
