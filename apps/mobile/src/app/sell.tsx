import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DetailsStep } from '../components/sell/details-step';
import { LocationStep } from '../components/sell/location-step';
import { PhotosStep } from '../components/sell/photos-step';
import { PreviewStep } from '../components/sell/preview-step';
import { PriceStep } from '../components/sell/price-step';
import { Body, Button, Notice, Title } from '../components/ui';
import { pickPhotos } from '../lib/photos';
import { usePush } from '../lib/push';
import { photoLimits } from '../lib/quick-listing';
import { useQuickListing, type QuickListing } from '../lib/use-quick-listing';
import { SPACE, TYPE, usePalette } from '../theme';

/**
 * Hızlı ilan (ADR-0071): fotoğraf → ayrıntılar (öneriyle) → fiyat → konum → ön izleme ve
 * yayın. Ekle sekmesinden kamera veya galeri seçilerek açılır; seçilen kaynak açılışta bir kez
 * çalışır (izin o dokunuşla istenir).
 */
export default function SellScreen() {
  const { t } = useTranslation();
  const palette = usePalette();
  const params = useLocalSearchParams();
  const flow = useQuickListing();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const source = params.source === 'camera' || params.source === 'library' ? params.source : null;
    if (!source) return;
    void pickPhotos(source, photoLimits(flow.market, null).max).then((result) => {
      if (result.status === 'ok') flow.addPhotos(result.photos);
    });
  }, [flow, params.source]);

  const close = () => {
    const touched = flow.draft.photos.length > 0 || flow.draft.title.trim() !== '';
    if (!touched || flow.published) {
      router.back();
      return;
    }
    Alert.alert(
      t('sell.close.title'),
      t(flow.draft.listingId ? 'sell.close.kept' : 'sell.close.lost'),
      [
        { text: t('sell.close.stay'), style: 'cancel' },
        { text: t('sell.close.leave'), style: 'destructive', onPress: () => router.back() },
      ],
    );
  };

  if (flow.published) return <Success flow={flow} />;

  const index = flow.steps.indexOf(flow.step);
  const last = flow.step === 'preview';

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: palette.background }]}>
      <View style={[styles.header, { borderBottomColor: palette.border }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('sell.close.button')}
          onPress={close}
          hitSlop={8}
          testID="sell-close"
        >
          <Ionicons name="close" size={24} color={palette.foreground} />
        </Pressable>
        <Text
          style={[TYPE.label, styles.flex, { color: palette.foreground }]}
          testID="sell-progress"
        >
          {t('sell.progress', { step: index + 1, total: flow.steps.length })}
        </Text>
      </View>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {flow.step === 'photos' ? <PhotosStep flow={flow} /> : null}
          {flow.step === 'details' ? <DetailsStep flow={flow} /> : null}
          {flow.step === 'price' ? <PriceStep flow={flow} /> : null}
          {flow.step === 'location' ? <LocationStep flow={flow} /> : null}
          {flow.step === 'preview' ? <PreviewStep flow={flow} /> : null}
          {flow.message ? (
            <Notice tone="error" testID="sell-message">
              {flow.message}
            </Notice>
          ) : null}
          {flow.busy === 'publishing' ? (
            <Body muted testID="sell-publishing">
              {t('sell.preview.publishing')}
            </Body>
          ) : null}
        </ScrollView>
        <View style={[styles.footer, { borderTopColor: palette.border }]}>
          {index > 0 ? (
            <View style={styles.flex}>
              <Button
                label={t('nav.back')}
                variant="secondary"
                onPress={() => flow.back()}
                disabled={flow.busy !== null}
                testID="sell-back"
              />
            </View>
          ) : null}
          {flow.mobileType ? (
            <View style={styles.flex}>
              <Button
                label={last ? t('sell.preview.publish') : t('sell.next')}
                busy={flow.busy !== null}
                onPress={() => void (last ? flow.publish() : flow.next())}
                testID={last ? 'sell-publish' : 'sell-next'}
              />
            </View>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Success({ flow }: { readonly flow: QuickListing }) {
  const { t } = useTranslation();
  const palette = usePalette();
  const published = flow.published!;
  const live = published.status === 'ACTIVE';
  const { suggest } = usePush();
  // Teklif ve iletileri kaçırmamak için bildirim izni ilk yayından sonra önerilir (ADR-0074).
  useEffect(() => {
    suggest();
  }, [suggest]);
  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: palette.background }]}>
      <View style={styles.success} testID="sell-success">
        <Ionicons
          name={live ? 'checkmark-circle-outline' : 'time-outline'}
          size={72}
          color={live ? palette.trust : palette.warning}
        />
        <Title>{t(live ? 'sell.success.live' : 'sell.success.review')}</Title>
        <Body muted>{t(live ? 'sell.success.liveBody' : 'sell.success.reviewBody')}</Body>
        {live ? (
          <Button
            label={t('sell.success.view')}
            onPress={() =>
              router.replace({ pathname: '/listing/[id]', params: { id: published.id } })
            }
            testID="sell-view"
          />
        ) : null}
        <Button
          label={t('sell.success.another')}
          variant="secondary"
          onPress={flow.reset}
          testID="sell-another"
        />
        <Button label={t('sell.success.done')} variant="link" onPress={() => router.back()} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.md,
    padding: SPACE.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  body: { padding: SPACE.lg, gap: SPACE.lg },
  footer: {
    flexDirection: 'row',
    gap: SPACE.md,
    padding: SPACE.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  success: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACE.lg,
    padding: SPACE.xl,
  },
});
