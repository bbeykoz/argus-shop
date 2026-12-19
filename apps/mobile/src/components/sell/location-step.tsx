import { NEIGHBORHOOD_MAX } from '@argus/types';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import type { QuickListing } from '../../lib/use-quick-listing';
import { SPACE, TYPE, usePalette } from '../../theme';
import { PlacePicker } from '../place-picker';
import { Body, Button, Heading, TextField } from '../ui';
import { useIssueText } from './issue-text';

/** Konum: il → ilçe (BG'de област → община) zorunlu, mahalle isteğe bağlı. */
export function LocationStep({ flow }: { readonly flow: QuickListing }) {
  const { t } = useTranslation();
  const palette = usePalette();
  const issue = useIssueText(flow.issues);
  const placeError = issue('placeId');
  const { draft } = flow;
  const [picking, setPicking] = useState(!draft.place);

  return (
    <View style={styles.step} testID="sell-step-location">
      <Heading>{t('sell.location.title')}</Heading>
      <Body muted>{t('sell.location.hint')}</Body>
      {picking ? (
        <PlacePicker
          testID="sell-place-picker"
          onPick={(place) => {
            flow.update({ place });
            setPicking(false);
          }}
          onCancel={() => setPicking(false)}
        />
      ) : (
        <>
          {draft.place ? (
            <Text style={[TYPE.body, { color: palette.foreground }]} testID="sell-place">
              {draft.place.name}
            </Text>
          ) : null}
          <Button
            label={draft.place ? t('sell.location.change') : t('sell.location.choose')}
            variant="secondary"
            onPress={() => setPicking(true)}
            testID="sell-choose-place"
          />
        </>
      )}
      {placeError ? (
        <Text style={[TYPE.small, { color: palette.danger }]}>{placeError}</Text>
      ) : null}
      <TextField
        label={t('sell.location.neighborhood')}
        value={draft.neighborhood}
        onChangeText={(neighborhood) => flow.update({ neighborhood })}
        maxLength={NEIGHBORHOOD_MAX}
        error={issue('neighborhood')}
        testID="sell-neighborhood"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  step: { gap: SPACE.md },
});
