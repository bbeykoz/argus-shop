import type { Carrier } from '@argus/config';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import type { ShipmentInput } from '../../lib/api/order-types';
import { TRACKING_NUMBER } from '@argus/types';
import { SPACE } from '../../theme';
import { Chip } from '../chip';
import { Sheet } from '../search-sheets';
import { Body, Button, Notice, TextField } from '../ui';

/**
 * Kargoya ver (ADR-0075): anlaşmalı gönderi kodu ya da kendi gönderimin takip numarası. Kapıda
 * ödemede yalnızca gönderi kodu (kurye tahsil edeceği tutarı bu kodla bilir).
 */
export function ShipSheet({
  visible,
  carriers,
  platformOnly,
  busy,
  error,
  onSubmit,
  onClose,
}: {
  readonly visible: boolean;
  readonly carriers: readonly Carrier[];
  readonly platformOnly: boolean;
  readonly busy: boolean;
  readonly error: string | null;
  readonly onSubmit: (input: ShipmentInput) => void;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<'PLATFORM' | 'MANUAL'>('PLATFORM');
  const [carrier, setCarrier] = useState<Carrier | null>(carriers[0] ?? null);
  const [tracking, setTracking] = useState('');
  const [invalid, setInvalid] = useState(false);

  const submit = () => {
    if (!carrier) return;
    if (mode === 'MANUAL') {
      const value = tracking.trim();
      if (!TRACKING_NUMBER.test(value)) {
        setInvalid(true);
        return;
      }
      onSubmit({ mode, carrier, trackingNumber: value });
      return;
    }
    onSubmit({ mode, carrier });
  };

  return (
    <Sheet visible={visible} title={t('orders.ship.title')} onClose={onClose} testID="ship-sheet">
      {platformOnly ? (
        <Body muted>{t('orders.ship.codPlatformOnly')}</Body>
      ) : (
        <View style={styles.group} accessibilityRole="radiogroup">
          {(['PLATFORM', 'MANUAL'] as const).map((option) => (
            <View key={option} style={styles.option}>
              <Chip
                label={t(`orders.ship.mode.${option}`)}
                active={mode === option}
                onPress={() => setMode(option)}
                testID={`ship-mode-${option}`}
              />
              <Body muted>{t(`orders.ship.modeHint.${option}`)}</Body>
            </View>
          ))}
        </View>
      )}
      <Body>{t('orders.checkout.carrier')}</Body>
      <View style={styles.chips}>
        {carriers.map((option) => (
          <Chip
            key={option}
            label={t(`orders.carriers.${option}`)}
            active={carrier === option}
            onPress={() => setCarrier(option)}
            testID={`ship-carrier-${option}`}
          />
        ))}
      </View>
      {mode === 'MANUAL' ? (
        <TextField
          label={t('orders.ship.trackingNumber')}
          value={tracking}
          onChangeText={(value) => {
            setTracking(value);
            setInvalid(false);
          }}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={40}
          error={invalid ? t('validation.invalid_format') : undefined}
          testID="ship-tracking"
        />
      ) : null}
      {error ? (
        <Notice tone="error" testID="ship-error">
          {error}
        </Notice>
      ) : null}
      <Button
        label={mode === 'MANUAL' ? t('orders.ship.submitManual') : t('orders.ship.submitPlatform')}
        onPress={submit}
        busy={busy}
        disabled={!carrier}
        testID="ship-submit"
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  group: { gap: SPACE.md },
  option: { gap: SPACE.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm },
});
