import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, RefreshControl, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GameTile } from '../components/game-tile';
import { Body, Button, Loading, Notice } from '../components/ui';
import { arrangeGames } from '../lib/games';
import { useGames } from '../lib/use-games';
import { MIN_TOUCH, RADIUS, SPACE, TYPE, usePalette } from '../theme';

const COLUMNS = 3;

/** Tüm Oyunlar: yazdıkça süzülen afiş ızgarası (giydirme son2; web'deki sayfanın eşi). */
export default function GamesScreen() {
  const { t } = useTranslation();
  const palette = usePalette();
  const { status, games, error, reload } = useGames();
  const [query, setQuery] = useState('');
  const shown = useMemo(() => arrangeGames(games, query), [games, query]);

  if (status === 'loading') return <Loading />;
  return (
    <SafeAreaView
      style={[styles.flex, { backgroundColor: palette.background }]}
      edges={['bottom', 'left', 'right']}
    >
      <TextInput
        accessibilityLabel={t('games.search')}
        placeholder={t('games.search')}
        placeholderTextColor={palette.mutedForeground}
        value={query}
        onChangeText={setQuery}
        autoCorrect={false}
        autoCapitalize="none"
        clearButtonMode="while-editing"
        maxLength={60}
        testID="games-search"
        style={[
          TYPE.body,
          styles.input,
          {
            color: palette.foreground,
            backgroundColor: palette.card,
            borderColor: palette.input,
          },
        ]}
      />
      <FlatList
        testID="games-grid"
        data={shown}
        keyExtractor={(game) => game.value}
        numColumns={COLUMNS}
        columnWrapperStyle={styles.row}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={false} onRefresh={reload} tintColor={palette.primary} />
        }
        renderItem={({ item }) => (
          <View style={styles.cell}>
            <GameTile game={item} />
          </View>
        )}
        ListHeaderComponent={
          error ? (
            <View style={styles.message}>
              <Notice tone="error" testID="games-error">
                {error}
              </Notice>
              <Button label={t('states.retry')} variant="secondary" onPress={reload} />
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          error ? undefined : (
            <Body muted testID="games-none">
              {t('games.none', { query: query.trim() })}
            </Body>
          )
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  input: {
    minHeight: MIN_TOUCH,
    margin: SPACE.md,
    marginBottom: 0,
    borderWidth: 1,
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACE.lg,
  },
  content: { padding: SPACE.md, gap: SPACE.md },
  row: { gap: SPACE.md },
  // Son satırda tek kalan karo sütun genişliğinde kalsın.
  cell: { flex: 1 / COLUMNS },
  message: { gap: SPACE.md },
});
