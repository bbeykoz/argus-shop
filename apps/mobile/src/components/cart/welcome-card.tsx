import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { useCart } from '../../lib/cart';
import { RADIUS, SPACE, usePalette } from '../../theme';
import { Body, Button, Card, Heading } from '../ui';

/** Girişte cihazdaki ürünler hesaba geçince bir kez: fotoğraflar yelpaze gibi açılır. */
export function WelcomeCard({ covers }: { readonly covers: readonly string[] }) {
  const { t } = useTranslation();
  const palette = usePalette();
  const { welcome, dismissWelcome } = useCart();
  if (!welcome || welcome.merged + welcome.skipped + welcome.full === 0) return null;
  // Birleştirilen ürünler sepetin sonundadır.
  const shown = welcome.merged > 0 ? covers.slice(-Math.min(4, welcome.merged)) : [];
  const title = welcome.merged > 0 ? 'title' : welcome.full > 0 ? 'titleFull' : 'titleEmpty';
  return (
    <Card>
      {shown.length > 0 ? (
        <View style={styles.fan} accessibilityElementsHidden importantForAccessibility="no">
          {shown.map((cover, i) => (
            <Image
              key={cover}
              source={cover}
              contentFit="cover"
              style={[
                styles.photo,
                {
                  borderColor: palette.card,
                  transform: [{ rotate: `${(i - (shown.length - 1) / 2) * 7}deg` }],
                },
              ]}
            />
          ))}
        </View>
      ) : null}
      <Heading>{t(`cart.welcome.${title}`)}</Heading>
      <Body testID="cart-welcome">
        {[
          ...(welcome.merged > 0 ? [t('cart.welcome.merged', { count: welcome.merged })] : []),
          ...(welcome.skipped > 0 ? [t('cart.welcome.skipped', { count: welcome.skipped })] : []),
          ...(welcome.full > 0 ? [t('cart.welcome.full', { count: welcome.full })] : []),
        ].join(' ')}
      </Body>
      <Button
        label={t('cart.welcome.close')}
        variant="link"
        onPress={dismissWelcome}
        testID="cart-welcome-close"
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  fan: { flexDirection: 'row', paddingLeft: SPACE.md, paddingVertical: SPACE.xs },
  photo: {
    width: 56,
    height: 64,
    marginLeft: -SPACE.md,
    borderWidth: 2,
    borderRadius: RADIUS.md,
  },
});
