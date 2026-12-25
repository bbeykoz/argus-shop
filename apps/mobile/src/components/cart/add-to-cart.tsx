import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { useCart } from '../../lib/cart';
import { SPACE } from '../../theme';
import { Body, Button, Notice } from '../ui';
import { Stepper } from './stepper';

/** "Sepete Ekle": yalnızca mağaza ürününde; eklenince "Sepete git" olur. Giriş gerekmez. */
export function AddToCart({
  listingId,
  max,
}: {
  readonly listingId: string;
  /** Seçilebilen en çok adet (mağaza stoğu). */
  readonly max: number;
}) {
  const { t } = useTranslation();
  const cart = useCart();
  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Üyenin sepeti bilinmiyorken düğme "zaten sepette" olabilir: gösterilmez.
  if (cart.mode !== 'guest' && cart.mode !== 'member') return null;
  if (cart.has(listingId)) {
    return (
      <Button
        label={t('cart.goTo')}
        variant="secondary"
        onPress={() => router.push('/cart')}
        testID="add-to-cart-go"
      />
    );
  }
  const add = async () => {
    setBusy(true);
    setError(null);
    setError(await cart.add(listingId, quantity));
    setBusy(false);
  };
  return (
    <View style={styles.gap}>
      {max > 1 ? (
        <View style={styles.row}>
          <Body>{t('cart.quantity')}</Body>
          <Stepper
            value={quantity}
            max={max}
            disabled={busy}
            onChange={setQuantity}
            testID="add-to-cart"
          />
        </View>
      ) : null}
      <Button
        label={t('cart.add')}
        variant="secondary"
        busy={busy}
        onPress={() => void add()}
        testID="add-to-cart"
      />
      {error ? (
        <Notice tone="error" testID="add-to-cart-error">
          {error}
        </Notice>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: SPACE.sm },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
