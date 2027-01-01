import { formatMoney } from '@argus/i18n';
import { priceChange } from '@argus/types';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { CartLine as Line } from '../../lib/api/cart-types';
import { reasonText } from '../../lib/cart';
import { usePreferences } from '../../lib/preferences';
import { MIN_TOUCH, RADIUS, SPACE, TYPE, usePalette } from '../../theme';
import { Stepper } from './stepper';

/** Sepet satırı: fotoğraf, fiyat ve değişimi, adet, çıkarma; alınamıyorsa nedeni. */
export function CartLineView({
  line,
  busy,
  onQuantity,
  onRemove,
}: {
  readonly line: Line;
  readonly busy: boolean;
  readonly onQuantity: (quantity: number) => void;
  readonly onRemove: () => void;
}) {
  const { t } = useTranslation();
  const palette = usePalette();
  const { locale } = usePreferences();
  const change = line.reason ? null : priceChange(line);
  const amounts = line.amounts;
  const adjustable = line.reason
    ? line.maxQuantity > 0 && line.quantity > line.maxQuantity
    : line.maxQuantity > 1;
  return (
    <View style={styles.row} testID={`cart-line-${line.ref}`}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={line.title}
        onPress={() => router.push({ pathname: '/listing/[id]', params: { id: line.listingId } })}
        style={[
          styles.photo,
          { backgroundColor: palette.muted },
          line.reason ? styles.unavailable : null,
        ]}
      >
        {line.cover ? (
          <Image
            source={line.cover}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={150}
            accessibilityIgnoresInvertColors
          />
        ) : null}
      </Pressable>
      <View style={styles.body}>
        <Text style={[TYPE.label, { color: palette.foreground }]} numberOfLines={2}>
          {line.title}
        </Text>
        {line.variant ? (
          <Text style={[TYPE.small, { color: palette.mutedForeground }]}>{line.variant}</Text>
        ) : null}
        {line.reason ? (
          <Text style={[TYPE.small, { color: palette.warningForeground }]}>
            {reasonText(t, line.reason)}
          </Text>
        ) : (
          <>
            {amounts ? (
              <Text style={[TYPE.heading, { color: palette.accent }]}>
                {formatMoney(
                  {
                    ...amounts.item,
                    amountMinor: amounts.item.amountMinor + amounts.multiBuy.amountMinor,
                  },
                  locale,
                )}
              </Text>
            ) : null}
            {change ? (
              <Text
                style={[
                  TYPE.small,
                  { color: change.direction === 'cheaper' ? palette.trust : palette.danger },
                ]}
              >
                {t(`cart.${change.direction}`, { amount: formatMoney(change.amount, locale) })}
              </Text>
            ) : null}
            <Text style={[TYPE.small, { color: palette.mutedForeground }]}>
              {line.fulfillment === 'DIGITAL'
                ? t('cart.instant')
                : amounts && amounts.shipping.amountMinor > 0
                  ? t('cart.shipping', { amount: formatMoney(amounts.shipping, locale) })
                  : t('cart.freeShipping')}
            </Text>
          </>
        )}
        <View style={styles.actions}>
          {adjustable ? (
            <Stepper
              value={line.quantity}
              max={line.maxQuantity}
              disabled={busy}
              onChange={onQuantity}
              testID="cart"
              suffix={`-${line.ref}`}
            />
          ) : (
            <View />
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('cart.removeOf', { title: line.title })}
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={onRemove}
            hitSlop={8}
            style={styles.remove}
            testID={`cart-remove-${line.ref}`}
          >
            <Text style={[TYPE.label, { color: palette.danger }]}>{t('cart.remove')}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: SPACE.md },
  photo: { width: 88, height: 104, borderRadius: RADIUS.md, overflow: 'hidden' },
  unavailable: { opacity: 0.4 },
  body: { flex: 1, gap: SPACE.xs },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  remove: { minHeight: MIN_TOUCH, justifyContent: 'center' },
});
