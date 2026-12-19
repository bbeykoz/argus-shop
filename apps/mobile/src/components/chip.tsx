import { Pressable, StyleSheet, Text } from 'react-native';
import { SPACE, TYPE, usePalette } from '../theme';

/** Seçilebilir küçük düğme (süzgeç seçenekleri). */
export function Chip({
  label,
  active,
  onPress,
  testID,
  removable,
}: {
  readonly label: string;
  readonly active: boolean;
  readonly onPress: () => void;
  readonly testID: string;
  readonly removable?: boolean;
}) {
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={label}
      onPress={onPress}
      testID={testID}
      style={[
        styles.chip,
        {
          backgroundColor: active ? palette.primary : palette.card,
          borderColor: active ? palette.primary : palette.input,
        },
      ]}
    >
      <Text
        style={[TYPE.small, { color: active ? palette.primaryForeground : palette.foreground }]}
      >
        {removable ? `${label}  ✕` : label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: SPACE.md,
    borderRadius: 999,
    borderWidth: 1,
  },
});
