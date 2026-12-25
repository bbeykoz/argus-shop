import Ionicons from '@expo/vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MIN_TOUCH, RADIUS, TYPE, usePalette } from '../../theme';

/** Adet seçici: eksi, sayı, artı. Sınırda düğme kapanır. */
export function Stepper({
  value,
  max,
  disabled = false,
  onChange,
  testID,
  suffix = '',
}: {
  readonly value: number;
  readonly max: number;
  readonly disabled?: boolean;
  readonly onChange: (next: number) => void;
  /** Düğmelerin kimlik öneki: `<testID>-less`, `-more`, `-quantity`. */
  readonly testID: string;
  readonly suffix?: string;
}) {
  const { t } = useTranslation();
  const palette = usePalette();
  const side = (step: 1 | -1, off: boolean) => {
    // Stok seçilen adedin altına düştüyse "eksi" kalan adede iner.
    const next = step < 0 ? Math.min(value - 1, max) : value + 1;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t('cart.quantity')}: ${next}`}
        accessibilityState={{ disabled: off }}
        disabled={off}
        onPress={() => onChange(next)}
        style={[styles.side, off && styles.off]}
        testID={`${testID}-${step < 0 ? 'less' : 'more'}${suffix}`}
      >
        <Ionicons name={step < 0 ? 'remove' : 'add'} size={20} color={palette.foreground} />
      </Pressable>
    );
  };
  return (
    <View style={[styles.row, { borderColor: palette.input }]}>
      {side(-1, disabled || value <= 1)}
      <Text
        style={[TYPE.label, styles.value, { color: palette.foreground }]}
        accessibilityLabel={`${t('cart.quantity')}: ${value}`}
        testID={`${testID}-quantity${suffix}`}
      >
        {value}
      </Text>
      {side(1, disabled || value >= max)}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: RADIUS.md },
  side: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  off: { opacity: 0.35 },
  value: { minWidth: 24, textAlign: 'center' },
});
