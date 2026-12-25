import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Animated, Pressable, StyleSheet, Text } from 'react-native';
import { useCart } from '../../lib/cart';
import { MIN_TOUCH, TYPE, usePalette } from '../../theme';

/** Başlıktaki sepet: ürün sayısı rozetiyle; sayı artınca rozet kısa süre büyür (ADR-0103). */
export function CartButton() {
  const { t } = useTranslation();
  const palette = usePalette();
  const { count } = useCart();
  const scale = useRef(new Animated.Value(1)).current;
  const before = useRef(count);
  useEffect(() => {
    const grew = count > before.current;
    before.current = count;
    if (!grew) return;
    scale.setValue(1.6);
    const animation = Animated.spring(scale, { toValue: 1, friction: 4, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [count, scale]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('cart.navLabel', { count })}
      onPress={() => router.push('/cart')}
      hitSlop={8}
      style={styles.button}
      testID="header-cart"
    >
      <Ionicons name="cart-outline" size={26} color={palette.foreground} />
      {count > 0 ? (
        <Animated.View
          style={[styles.badge, { backgroundColor: palette.primary, transform: [{ scale }] }]}
        >
          <Text
            style={[TYPE.small, styles.count, { color: palette.primaryForeground }]}
            testID="header-cart-badge"
          >
            {count}
          </Text>
        </Animated.View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: 4,
    right: 0,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  count: { fontSize: 11, lineHeight: 14, fontWeight: '700' },
});
