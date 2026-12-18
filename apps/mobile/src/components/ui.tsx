import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MIN_TOUCH, RADIUS, SPACE, TYPE, usePalette } from '../theme';

/** Kaydırılabilir, klavyeden kaçan ekran gövdesi. */
export function Screen({
  children,
  testID,
}: {
  readonly children: ReactNode;
  readonly testID?: string;
}) {
  const palette = usePalette();
  return (
    <SafeAreaView
      style={[styles.flex, { backgroundColor: palette.background }]}
      edges={['bottom', 'left', 'right']}
    >
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.screen}
          keyboardShouldPersistTaps="handled"
          testID={testID}
        >
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function Title({ children }: { readonly children: ReactNode }) {
  const palette = usePalette();
  return (
    <Text accessibilityRole="header" style={[TYPE.title, { color: palette.foreground }]}>
      {children}
    </Text>
  );
}

export function Heading({ children }: { readonly children: ReactNode }) {
  const palette = usePalette();
  return (
    <Text accessibilityRole="header" style={[TYPE.heading, { color: palette.foreground }]}>
      {children}
    </Text>
  );
}

export function Body({
  children,
  muted,
  testID,
}: {
  readonly children: ReactNode;
  readonly muted?: boolean;
  readonly testID?: string;
}) {
  const palette = usePalette();
  return (
    <Text
      testID={testID}
      style={[TYPE.body, { color: muted ? palette.mutedForeground : palette.foreground }]}
    >
      {children}
    </Text>
  );
}

export type ButtonVariant = 'primary' | 'secondary' | 'link' | 'danger';

export function Button({
  label,
  onPress,
  variant = 'primary',
  busy,
  disabled,
  testID,
}: {
  readonly label: string;
  readonly onPress: () => void;
  readonly variant?: ButtonVariant;
  readonly busy?: boolean;
  readonly disabled?: boolean;
  readonly testID?: string;
}) {
  const palette = usePalette();
  const inactive = Boolean(disabled || busy);
  const colors = {
    primary: { bg: palette.primary, fg: palette.primaryForeground, border: palette.primary },
    secondary: { bg: palette.card, fg: palette.foreground, border: palette.input },
    danger: { bg: palette.card, fg: palette.danger, border: palette.danger },
    link: { bg: 'transparent', fg: palette.primary, border: 'transparent' },
  }[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: Boolean(busy) }}
      accessibilityLabel={label}
      disabled={inactive}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.button,
        variant === 'link' && styles.linkButton,
        { backgroundColor: colors.bg, borderColor: colors.border },
        (pressed || inactive) && styles.dimmed,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={colors.fg} />
      ) : (
        <Text style={[TYPE.label, { color: colors.fg }]}>{label}</Text>
      )}
    </Pressable>
  );
}

export function TextField({
  label,
  error,
  ...input
}: TextInputProps & { readonly label: string; readonly error?: string | undefined }) {
  const palette = usePalette();
  return (
    <View style={styles.field}>
      <Text style={[TYPE.label, { color: palette.foreground }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={palette.mutedForeground}
        {...input}
        style={[
          styles.input,
          TYPE.body,
          {
            color: palette.foreground,
            backgroundColor: palette.card,
            borderColor: error ? palette.danger : palette.input,
          },
        ]}
      />
      {error ? <Text style={[TYPE.small, { color: palette.danger }]}>{error}</Text> : null}
    </View>
  );
}

/** Etiketi metin veya bağlantı içeren onay kutusu (ör. sözleşme onayı). */
export function Checkbox({
  checked,
  onChange,
  label,
  accessibilityLabel,
  error,
  testID,
}: {
  readonly checked: boolean;
  readonly onChange: (next: boolean) => void;
  readonly label: ReactNode;
  readonly accessibilityLabel: string;
  readonly error?: string | undefined;
  readonly testID?: string;
}) {
  const palette = usePalette();
  return (
    <View style={styles.field}>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked }}
          accessibilityLabel={accessibilityLabel}
          onPress={() => onChange(!checked)}
          hitSlop={SPACE.sm}
          testID={testID}
          style={[
            styles.box,
            {
              borderColor: error ? palette.danger : palette.input,
              backgroundColor: checked ? palette.primary : palette.card,
            },
          ]}
        >
          {checked ? (
            <View style={[styles.tick, { backgroundColor: palette.primaryForeground }]} />
          ) : null}
        </Pressable>
        <View style={styles.flex}>{label}</View>
      </View>
      {error ? <Text style={[TYPE.small, { color: palette.danger }]}>{error}</Text> : null}
    </View>
  );
}

export function Toggle({
  value,
  onChange,
  label,
  disabled,
  testID,
}: {
  readonly value: boolean;
  readonly onChange: (next: boolean) => void;
  readonly label: string;
  readonly disabled?: boolean;
  readonly testID?: string;
}) {
  const palette = usePalette();
  return (
    <View style={[styles.row, styles.toggle]}>
      <Text style={[TYPE.body, styles.flex, { color: palette.foreground }]}>{label}</Text>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        testID={testID}
        trackColor={{ true: palette.trust, false: palette.input }}
      />
    </View>
  );
}

export type NoticeTone = 'info' | 'error' | 'success' | 'warning';

/** Ekran düzeyinde mesaj; ekran okuyucuya hemen okunur. */
export function Notice({
  tone,
  children,
  testID,
}: {
  readonly tone: NoticeTone;
  readonly children: ReactNode;
  readonly testID?: string;
}) {
  const palette = usePalette();
  const colors = {
    info: { bg: palette.muted, fg: palette.foreground },
    error: { bg: palette.dangerMuted, fg: palette.danger },
    success: { bg: palette.trustMuted, fg: palette.trust },
    warning: { bg: palette.warning, fg: palette.warningForeground },
  }[tone];
  return (
    <View
      accessibilityLiveRegion="polite"
      accessibilityRole={tone === 'error' ? 'alert' : 'summary'}
      testID={testID}
      style={[styles.notice, { backgroundColor: colors.bg }]}
    >
      {typeof children === 'string' ? (
        <Text style={[TYPE.small, { color: colors.fg }]}>{children}</Text>
      ) : (
        children
      )}
    </View>
  );
}

/** Çizgisiz, gruplanmış ayar kartı. */
export function Card({ children }: { readonly children: ReactNode }) {
  const palette = usePalette();
  return (
    <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
      {children}
    </View>
  );
}

export function Loading() {
  const palette = usePalette();
  return (
    <View style={[styles.center, { backgroundColor: palette.background }]}>
      <ActivityIndicator color={palette.primary} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { padding: SPACE.lg, gap: SPACE.lg, flexGrow: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  button: {
    minHeight: MIN_TOUCH,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACE.lg,
  },
  linkButton: { alignSelf: 'flex-start', paddingHorizontal: 0 },
  dimmed: { opacity: 0.6 },
  field: { gap: SPACE.xs },
  input: {
    minHeight: MIN_TOUCH,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACE.md,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md },
  toggle: { minHeight: MIN_TOUCH },
  box: {
    width: 24,
    height: 24,
    borderWidth: 2,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tick: { width: 10, height: 10, borderRadius: 2 },
  notice: { borderRadius: RADIUS.md, padding: SPACE.md, gap: SPACE.sm },
  card: { borderRadius: RADIUS.lg, borderWidth: 1, padding: SPACE.lg, gap: SPACE.md },
});
