import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet } from 'react-native';
import { useFavorites } from '../lib/favorites';
import { MIN_TOUCH, RADIUS, usePalette } from '../theme';

/** Kalp düğmesi. Oturum yoksa giriş ekranı açılır. */
export function FavoriteButton({
  listingId,
  variant = 'overlay',
}: {
  readonly listingId: string;
  readonly variant?: 'overlay' | 'plain';
}) {
  const { t } = useTranslation();
  const palette = usePalette();
  const favorites = useFavorites();
  const active = favorites.isFavorite(listingId);

  const press = async () => {
    if ((await favorites.toggle(listingId)) === 'login') router.push('/login');
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={active ? t('favorites.remove') : t('favorites.add')}
      accessibilityState={{ selected: active }}
      hitSlop={8}
      onPress={() => void press()}
      testID={`favorite-${listingId}`}
      style={[
        styles.button,
        variant === 'overlay' && { backgroundColor: palette.card, borderRadius: RADIUS.full },
      ]}
    >
      <Ionicons
        name={active ? 'heart' : 'heart-outline'}
        size={22}
        color={active ? palette.danger : palette.foreground}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: MIN_TOUCH - 8,
    height: MIN_TOUCH - 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
