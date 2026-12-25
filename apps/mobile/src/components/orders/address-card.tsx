import type { Carrier } from '@argus/config';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import type { AddressDraft } from '../../lib/checkout';
import { SPACE } from '../../theme';
import { Chip } from '../chip';
import { PlacePicker } from '../place-picker';
import { Body, Button, Card, Heading, Notice, TextField } from '../ui';

/** Teslim adresi veya kargo ofisi; tek ürünlü ödeme ve sepet ödemesi aynı kartı kullanır. */
export function AddressCard({
  address,
  carriers,
  errors,
  hint,
  onChange,
}: {
  readonly address: AddressDraft;
  /** Ofis teslimi yapan firmalar; boşsa yalnızca adres. */
  readonly carriers: readonly Carrier[];
  /** Alan hataları (`address.*`). */
  readonly errors: Readonly<Record<string, string>>;
  readonly hint?: string;
  readonly onChange: (patch: Partial<AddressDraft>) => void;
}) {
  const { t } = useTranslation();
  const [picking, setPicking] = useState(false);
  const point = address.kind === 'POINT';
  const field = (name: string) => errors[`address.${name}`];
  const placeError = field('placeId');
  return (
    <Card>
      <View style={styles.gap} testID="checkout-address">
        <Heading>{t('orders.checkout.address')}</Heading>
        {hint ? <Body muted>{hint}</Body> : null}
        {carriers.length > 0 ? (
          <View style={styles.chips} accessibilityRole="radiogroup">
            {(['ADDRESS', 'POINT'] as const).map((option) => (
              <Chip
                key={option}
                label={t(`orders.checkout.kind.${option}`)}
                active={address.kind === option}
                onPress={() => onChange({ kind: option })}
                testID={`address-kind-${option}`}
              />
            ))}
          </View>
        ) : null}
        <TextField
          label={t('orders.checkout.fullName')}
          value={address.fullName}
          onChangeText={(fullName) => onChange({ fullName })}
          autoComplete="name"
          maxLength={100}
          error={field('fullName')}
          testID="address-fullName"
        />
        <TextField
          label={t('orders.checkout.phone')}
          value={address.phone}
          onChangeText={(phone) => onChange({ phone })}
          keyboardType="phone-pad"
          autoComplete="tel"
          maxLength={20}
          error={field('phone')}
          testID="address-phone"
        />
        {point ? (
          <>
            <Body>{t('orders.checkout.carrier')}</Body>
            <View style={styles.chips}>
              {carriers.map((option) => (
                <Chip
                  key={option}
                  label={t(`orders.carriers.${option}`)}
                  active={address.carrier === option}
                  onPress={() => onChange({ carrier: option })}
                  testID={`address-carrier-${option}`}
                />
              ))}
            </View>
            <TextField
              label={t('orders.checkout.pointCode')}
              value={address.pointCode}
              onChangeText={(pointCode) => onChange({ pointCode })}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={40}
              error={field('pointCode') ?? field('carrier')}
              testID="address-pointCode"
            />
            <Body muted>{t('orders.checkout.pointCodeHint')}</Body>
          </>
        ) : (
          <>
            <Body>{t('orders.app.place')}</Body>
            {picking ? (
              <PlacePicker
                onPick={(place) => {
                  onChange({ place });
                  setPicking(false);
                }}
                onCancel={() => setPicking(false)}
                testID="address-place-picker"
              />
            ) : (
              <Button
                label={address.place?.name ?? t('orders.checkout.choose')}
                variant="secondary"
                onPress={() => setPicking(true)}
                testID="address-place"
              />
            )}
            {placeError ? (
              <Notice tone="error" testID="address-place-error">
                {placeError}
              </Notice>
            ) : null}
            <TextField
              label={t('orders.checkout.neighborhood')}
              value={address.neighborhood}
              onChangeText={(neighborhood) => onChange({ neighborhood })}
              maxLength={100}
              error={field('neighborhood')}
              testID="address-neighborhood"
            />
            <TextField
              label={t('orders.checkout.line')}
              value={address.line}
              onChangeText={(line) => onChange({ line })}
              autoComplete="street-address"
              maxLength={250}
              multiline
              error={field('line')}
              testID="address-line"
            />
            <TextField
              label={t('orders.checkout.postalCode')}
              value={address.postalCode}
              onChangeText={(postalCode) => onChange({ postalCode })}
              keyboardType="number-pad"
              autoComplete="postal-code"
              maxLength={10}
              error={field('postalCode')}
              testID="address-postalCode"
            />
          </>
        )}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  gap: { gap: SPACE.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm },
});
