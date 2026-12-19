import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { pickPhotos, type PickResult } from '../../lib/photos';
import { photoLimits } from '../../lib/quick-listing';
import type { QuickListing } from '../../lib/use-quick-listing';
import { RADIUS, SPACE, TYPE, usePalette } from '../../theme';
import { Body, Button, Heading, Notice } from '../ui';
import { useIssueText } from './issue-text';

type Problem = Exclude<PickResult['status'], 'ok' | 'cancelled'> | 'blocked';

/** Fotoğraflar: kamera veya galeri, kapak seçimi, silme; yükleme durumu küçük resimde. */
export function PhotosStep({ flow }: { readonly flow: QuickListing }) {
  const { t } = useTranslation();
  const palette = usePalette();
  const issue = useIssueText(flow.issues);
  const photosError = issue('photos');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const { max } = photoLimits(flow.market, flow.draft.category?.listingType ?? null);
  const remaining = max - flow.draft.photos.length;

  const add = async (source: 'camera' | 'library') => {
    setBusy(true);
    setProblem(null);
    const result = await pickPhotos(source, remaining);
    setBusy(false);
    if (result.status === 'ok') flow.addPhotos(result.photos);
    else if (result.status === 'denied') setProblem(result.canAskAgain ? 'denied' : 'blocked');
    else if (result.status === 'failed') setProblem('failed');
  };

  return (
    <View style={styles.step} testID="sell-step-photos">
      <Heading>{t('sell.photos.title')}</Heading>
      <Body muted>{t('sell.photos.hint', { max })}</Body>
      <View style={styles.grid}>
        {flow.draft.photos.map((photo, index) => {
          const upload = flow.uploads[photo.id];
          return (
            <View key={photo.id} style={styles.cell} testID={`sell-photo-${index}`}>
              <Image source={{ uri: photo.uri }} style={styles.image} contentFit="cover" />
              {index === 0 ? (
                <Text
                  style={[
                    TYPE.small,
                    styles.cover,
                    { backgroundColor: palette.primary, color: palette.primaryForeground },
                  ]}
                >
                  {t('sell.photos.cover')}
                </Text>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('sell.photos.makeCover')}
                  onPress={() => flow.makeCover(photo.id)}
                  style={[styles.cover, { backgroundColor: palette.card }]}
                  testID={`sell-photo-cover-${index}`}
                >
                  <Text style={[TYPE.small, { color: palette.foreground }]}>
                    {t('sell.photos.makeCover')}
                  </Text>
                </Pressable>
              )}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('sell.photos.remove')}
                onPress={() => flow.removePhoto(photo.id)}
                hitSlop={8}
                style={[styles.remove, { backgroundColor: palette.card }]}
                testID={`sell-photo-remove-${index}`}
              >
                <Ionicons name="close" size={16} color={palette.foreground} />
              </Pressable>
              {upload?.status === 'failed' ? (
                <View style={[styles.badge, { backgroundColor: palette.danger }]}>
                  <Ionicons name="alert" size={14} color={palette.primaryForeground} />
                </View>
              ) : upload?.status === 'uploaded' ? (
                <View style={[styles.badge, { backgroundColor: palette.trust }]}>
                  <Ionicons name="checkmark" size={14} color={palette.trustForeground} />
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
      {photosError ? (
        <Notice tone="error" testID="sell-photos-error">
          {photosError}
        </Notice>
      ) : null}
      {problem ? (
        <Notice tone="warning" testID="sell-photos-problem">
          {t(`sell.photos.${problem}`)}
        </Notice>
      ) : null}
      {problem === 'blocked' ? (
        <Button
          label={t('search.location.settings')}
          variant="link"
          onPress={() => void Linking.openSettings()}
        />
      ) : null}
      {remaining > 0 ? (
        <View style={styles.actions}>
          <Button
            label={t('sell.photos.camera')}
            variant="secondary"
            busy={busy}
            onPress={() => void add('camera')}
            testID="sell-add-camera"
          />
          <Button
            label={t('sell.photos.library')}
            variant="secondary"
            busy={busy}
            onPress={() => void add('library')}
            testID="sell-add-library"
          />
        </View>
      ) : (
        <Body muted>{t('sell.photos.full', { max })}</Body>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  step: { gap: SPACE.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm },
  cell: { width: '31%', aspectRatio: 1, borderRadius: RADIUS.md, overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
  cover: {
    position: 'absolute',
    left: SPACE.xs,
    bottom: SPACE.xs,
    paddingHorizontal: SPACE.xs,
    borderRadius: RADIUS.sm,
    overflow: 'hidden',
  },
  remove: {
    position: 'absolute',
    right: SPACE.xs,
    top: SPACE.xs,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    left: SPACE.xs,
    top: SPACE.xs,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: { gap: SPACE.sm },
});
