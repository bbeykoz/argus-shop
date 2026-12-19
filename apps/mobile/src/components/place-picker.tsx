import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import type { PlaceView } from '../lib/api/listing-types';
import { loadPlaces } from '../lib/places';
import { usePreferences } from '../lib/preferences';
import { useSession } from '../lib/session';
import { SPACE, TYPE, usePalette } from '../theme';
import { Chip } from './chip';
import { Button, Loading, Notice } from './ui';

/**
 * İl, ardından ilçe (BG'de област, ardından община). `allowParent` ile ilin "Tümü" seçeneği
 * de sunulur (aramada ilçelerdeki ilanlar dahil); ilan konumunda ilçe zorunludur.
 */
export function PlacePicker({
  onPick,
  onCancel,
  allowParent = false,
  testID = 'place-picker',
}: {
  readonly onPick: (place: { id: string; name: string }) => void;
  readonly onCancel: () => void;
  readonly allowParent?: boolean;
  readonly testID?: string;
}) {
  const { t } = useTranslation();
  const palette = usePalette();
  const { api } = useSession();
  const { market, suggestedMarket, locale } = usePreferences();
  const [parent, setParent] = useState<PlaceView | null>(null);
  const [rows, setRows] = useState<readonly PlaceView[] | null | 'loading'>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setRows('loading');
    void loadPlaces(api, market ?? suggestedMarket, locale, parent?.id).then((result) => {
      if (live) setRows(result);
    });
    return () => {
      live = false;
    };
  }, [api, market, suggestedMarket, locale, parent, attempt]);

  return (
    <View style={styles.group} testID={testID}>
      <View style={styles.pickerHeader}>
        <Text style={[TYPE.label, styles.flex, { color: palette.foreground }]}>
          {parent ? parent.name : t('search.location.pickPlace')}
        </Text>
        <Button
          label={parent ? t('nav.back') : t('search.close')}
          variant="link"
          onPress={() => (parent ? setParent(null) : onCancel())}
          testID="place-back"
        />
      </View>
      {rows === 'loading' ? (
        <Loading />
      ) : rows === null ? (
        <>
          <Notice tone="error">{t('states.error')}</Notice>
          <Button
            label={t('states.retry')}
            variant="secondary"
            onPress={() => setAttempt((n) => n + 1)}
          />
        </>
      ) : (
        <View style={styles.chips}>
          {parent && allowParent ? (
            <Chip
              label={t('search.location.allOf', { name: parent.name })}
              active={false}
              onPress={() => onPick({ id: parent.id, name: parent.name })}
              testID="place-all"
            />
          ) : null}
          {rows.map((place) => (
            <Chip
              key={place.id}
              label={place.name}
              active={false}
              onPress={() =>
                parent
                  ? onPick({ id: place.id, name: `${place.name}, ${parent.name}` })
                  : setParent(place)
              }
              testID={`place-${place.code}`}
            />
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  group: { gap: SPACE.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm },
  pickerHeader: { flexDirection: 'row', alignItems: 'center' },
});
