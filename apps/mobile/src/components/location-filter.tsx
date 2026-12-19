import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { requestLocation, type LocationResult } from '../lib/location';
import { DEFAULT_RADIUS, RADII, withoutLocation, type SearchFilters } from '../lib/search';
import { SPACE, TYPE, usePalette } from '../theme';
import { Chip } from './chip';
import { PlacePicker } from './place-picker';
import { Button, Notice } from './ui';

export type LocationProblem = Exclude<LocationResult['status'], 'ok'> | 'blocked';

/** Konum isteğinin sonucunu süzgeçlere uygular; sorun varsa onu döndürür. */
export function applyLocation(
  filters: SearchFilters,
  result: LocationResult,
): SearchFilters | LocationProblem {
  if (result.status === 'ok') {
    // İl/ilçe seçimi bırakılır; sıralama (en yakın dahil) korunur.
    const { place: _place, near: _near, radiusKm, ...rest } = filters;
    return { ...rest, near: result.coords, radiusKm: radiusKm ?? DEFAULT_RADIUS };
  }
  if (result.status === 'denied') return result.canAskAgain ? 'denied' : 'blocked';
  return 'unavailable';
}

/**
 * Süzgeç sayfasında konum: cihaz konumu ve yarıçap ya da il/ilçe seçimi. İzin yalnızca
 * "Konumumu kullan"a dokununca istenir; verilmezse il/ilçe seçici önerilir.
 */
export function LocationFilter({
  draft,
  onChange,
  problem: initialProblem = null,
}: {
  readonly draft: SearchFilters;
  readonly onChange: (next: SearchFilters) => void;
  readonly problem?: LocationProblem | null;
}) {
  const { t } = useTranslation();
  const palette = usePalette();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<LocationProblem | null>(initialProblem);
  const [picking, setPicking] = useState(false);

  const locate = async () => {
    setBusy(true);
    setProblem(null);
    const next = applyLocation(draft, await requestLocation());
    setBusy(false);
    if (typeof next === 'string') setProblem(next);
    else onChange(next);
  };

  if (picking) {
    return (
      <PlacePicker
        onPick={(place) => {
          setPicking(false);
          setProblem(null);
          onChange({ ...withoutLocation(draft), place });
        }}
        onCancel={() => setPicking(false)}
        allowParent
      />
    );
  }

  return (
    <View style={styles.group}>
      <Text style={[TYPE.label, { color: palette.foreground }]}>{t('search.location.title')}</Text>
      {draft.near ? (
        <>
          <View style={styles.chips}>
            <Chip
              label={t('search.location.myLocation')}
              active
              removable
              onPress={() => onChange(withoutLocation(draft))}
              testID="filter-location-clear"
            />
          </View>
          <Text style={[TYPE.small, { color: palette.mutedForeground }]}>
            {t('search.location.radius')}
          </Text>
          <View style={styles.chips} accessibilityRole="radiogroup">
            {RADII.map((radius) => (
              <Chip
                key={radius}
                label={t('search.location.km', { radius })}
                active={(draft.radiusKm ?? DEFAULT_RADIUS) === radius}
                onPress={() => onChange({ ...draft, radiusKm: radius })}
                testID={`filter-radius-${radius}`}
              />
            ))}
          </View>
        </>
      ) : draft.place ? (
        <View style={styles.chips}>
          <Chip
            label={draft.place.name}
            active
            removable
            onPress={() => onChange(withoutLocation(draft))}
            testID="filter-place-clear"
          />
        </View>
      ) : (
        <View style={styles.actions}>
          <Button
            label={t('search.location.useMine')}
            variant="secondary"
            busy={busy}
            onPress={() => void locate()}
            testID="filter-location"
          />
          <Button
            label={t('search.location.pickPlace')}
            variant="secondary"
            onPress={() => setPicking(true)}
            testID="filter-place"
          />
        </View>
      )}
      {problem ? (
        <Notice tone="warning" testID="location-problem">
          {t(`search.location.${problem}`)}
        </Notice>
      ) : null}
      {problem === 'blocked' ? (
        <Button
          label={t('search.location.settings')}
          variant="link"
          onPress={() => void Linking.openSettings()}
          testID="location-settings"
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: SPACE.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm },
  actions: { gap: SPACE.sm },
});
