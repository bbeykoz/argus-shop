import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, StyleSheet, Text, View } from 'react-native';
import type { PlaceView } from '../lib/api/listing-types';
import { requestLocation, type LocationResult } from '../lib/location';
import { loadPlaces } from '../lib/places';
import { usePreferences } from '../lib/preferences';
import { DEFAULT_RADIUS, RADII, withoutLocation, type SearchFilters } from '../lib/search';
import { useSession } from '../lib/session';
import { SPACE, TYPE, usePalette } from '../theme';
import { Chip } from './chip';
import { Button, Loading, Notice } from './ui';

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

/** İl, ardından ilçe; "Tümü" seçeneği ili seçer (ilçelerdeki ilanlar dahil). */
function PlacePicker({
  onPick,
  onCancel,
}: {
  readonly onPick: (place: { id: string; name: string }) => void;
  readonly onCancel: () => void;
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
    <View style={styles.group} testID="place-picker">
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
          {parent ? (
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
  actions: { gap: SPACE.sm },
  pickerHeader: { flexDirection: 'row', alignItems: 'center' },
});
