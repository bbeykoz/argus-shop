import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { GameItem } from '../lib/api/listing-types';
import { gameColors, gameIcon } from '../lib/games';
import { RADIUS, SPACE, TYPE, usePalette } from '../theme';

/** Karonun yazısı her oyun renginde koyu zeminin üstündedir. */
const ON_ART = '#ffffff';

/**
 * Oyunun görseli: panelden yüklenen afiş ya da oyunun renginde, türünün simgesiyle çizilen karo.
 * Süstür; oyunun adını saran bağlantının etiketi söyler. Kapladığı alanı üst öğe belirler.
 */
export function GameArt({
  game,
  titled = true,
}: {
  readonly game: Pick<GameItem, 'value' | 'name' | 'imageUrl'>;
  /** Adı karonun üstünde yazar; ad yanında zaten yazıyorsa kapatılır. */
  readonly titled?: boolean;
}) {
  if (game.imageUrl) {
    return (
      <Image
        source={game.imageUrl}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        transition={150}
        recyclingKey={game.value}
        accessibilityIgnoresInvertColors
        testID={`game-poster-${game.value}`}
      />
    );
  }
  const colors = gameColors(game.value);
  return (
    <View
      style={[StyleSheet.absoluteFill, styles.art, { backgroundColor: colors.base }]}
      testID={`game-art-${game.value}`}
    >
      <View style={[styles.glow, { backgroundColor: colors.glow }]} />
      <Ionicons name={gameIcon(game.value)} size={64} color={ON_ART} style={styles.icon} />
      {titled ? (
        <Text style={[TYPE.label, styles.title]} numberOfLines={3}>
          {game.name}
        </Text>
      ) : null}
    </View>
  );
}

/** Tüm Oyunlar ızgarasının ve Keşfet şeridinin karosu; oyunun sayfasını açar. */
export function GameTile({ game }: { readonly game: GameItem }) {
  const { t } = useTranslation();
  const palette = usePalette();
  const count = game.count === null ? null : t('games.count', { count: game.count });
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={[game.name, game.isNew ? t('games.new') : null, count]
        .filter(Boolean)
        .join(', ')}
      onPress={() => router.push({ pathname: '/game/[value]', params: { value: game.value } })}
      testID={`game-tile-${game.value}`}
      style={({ pressed }) => [
        styles.tile,
        { backgroundColor: palette.card, borderColor: pressed ? palette.ring : palette.border },
      ]}
    >
      <View style={styles.poster}>
        <GameArt game={game} />
        {game.isNew ? (
          <Text
            style={[
              TYPE.small,
              styles.new,
              { backgroundColor: palette.primary, color: palette.primaryForeground },
            ]}
          >
            {t('games.new')}
          </Text>
        ) : null}
      </View>
      <View style={styles.caption}>
        <Text style={[TYPE.small, styles.name, { color: palette.foreground }]} numberOfLines={1}>
          {game.name}
        </Text>
        {count ? (
          <Text style={[TYPE.small, { color: palette.mutedForeground }]} numberOfLines={1}>
            {count}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: { flex: 1, borderWidth: 1, borderRadius: RADIUS.md, overflow: 'hidden' },
  poster: { width: '100%', aspectRatio: 3 / 4 },
  art: { overflow: 'hidden', justifyContent: 'flex-end', padding: SPACE.sm },
  glow: {
    position: 'absolute',
    top: '-25%',
    right: '-35%',
    width: '110%',
    aspectRatio: 1,
    borderRadius: 999,
    opacity: 0.55,
  },
  icon: { position: 'absolute', top: SPACE.md, alignSelf: 'center', opacity: 0.28 },
  title: { color: ON_ART, fontWeight: '800' },
  new: {
    position: 'absolute',
    top: SPACE.xs,
    left: SPACE.xs,
    paddingHorizontal: SPACE.sm,
    borderRadius: RADIUS.sm,
    overflow: 'hidden',
    fontWeight: '700',
  },
  caption: { padding: SPACE.sm },
  name: { fontWeight: '600' },
});
