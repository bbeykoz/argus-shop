import { StyleSheet, Text, View } from 'react-native';
import { SPACE, TYPE, usePalette } from '../../theme';

/** Tutar dökümünde bir satır: solda etiket, sağda değer (toplam kalın). */
export function Line({
  label,
  value,
  strong,
  testID,
}: {
  readonly label: string;
  readonly value: string;
  readonly strong?: boolean;
  readonly testID?: string;
}) {
  const palette = usePalette();
  const weight = strong ? '700' : '400';
  return (
    <View style={styles.line}>
      <Text style={[TYPE.body, styles.flex, { color: palette.foreground, fontWeight: weight }]}>
        {label}
      </Text>
      <Text
        style={[TYPE.body, { color: palette.foreground, fontWeight: weight }]}
        selectable
        testID={testID}
      >
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  line: { flexDirection: 'row', gap: SPACE.md },
});
