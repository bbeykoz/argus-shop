import { useEffect, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import type { ListingCard } from '../lib/api/listing-types';
import { useFavorites } from '../lib/favorites';
import { SPACE, usePalette } from '../theme';
import { ListingCardView } from './listing-card';
import { Body, Button, Notice } from './ui';

export interface ListingGridProps {
  readonly items: readonly ListingCard[];
  readonly header?: ReactElement | null;
  /** İlk yükleme sürüyor (liste boşken gösterge). */
  readonly loading: boolean;
  readonly loadingMore?: boolean;
  readonly refreshing?: boolean;
  readonly error?: string | null;
  readonly emptyText: string;
  readonly onRefresh?: () => void;
  readonly onEndReached?: () => void;
  readonly onRetry?: () => void;
  readonly testID?: string;
}

/** İki sütunlu ilan ızgarası: aşağı çekince yenileme, sona gelince sonraki sayfa. */
export function ListingGrid({
  items,
  header,
  loading,
  loadingMore,
  refreshing,
  error,
  emptyText,
  onRefresh,
  onEndReached,
  onRetry,
  testID,
}: ListingGridProps) {
  const { t } = useTranslation();
  const palette = usePalette();
  const favorites = useFavorites();

  useEffect(() => {
    favorites.check(items.map((item) => item.id));
  }, [favorites, items]);

  const footer = (
    <View style={styles.footer}>
      {error ? (
        <Notice tone="error" testID="grid-error">
          {error}
        </Notice>
      ) : null}
      {error && onRetry ? (
        <Button label={t('states.retry')} variant="secondary" onPress={onRetry} />
      ) : null}
      {loading || loadingMore ? <ActivityIndicator color={palette.primary} /> : null}
      {!loading && !error && items.length === 0 ? (
        <Body muted testID="grid-empty">
          {emptyText}
        </Body>
      ) : null}
    </View>
  );

  return (
    <FlatList
      testID={testID}
      data={items}
      keyExtractor={(item) => item.id}
      numColumns={2}
      columnWrapperStyle={styles.row}
      contentContainerStyle={styles.content}
      renderItem={({ item }) => (
        <View style={styles.cell}>
          <ListingCardView card={item} />
        </View>
      )}
      ListHeaderComponent={header ?? undefined}
      ListFooterComponent={footer}
      onEndReached={onEndReached}
      onEndReachedThreshold={0.5}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={Boolean(refreshing)}
            onRefresh={onRefresh}
            tintColor={palette.primary}
          />
        ) : undefined
      }
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: SPACE.md, gap: SPACE.md },
  row: { gap: SPACE.md },
  // Tek kalan son kart sütun genişliğinde kalsın (tam satıra yayılmasın).
  cell: { flex: 0.5 },
  footer: { paddingVertical: SPACE.lg, gap: SPACE.md, alignItems: 'stretch' },
});
