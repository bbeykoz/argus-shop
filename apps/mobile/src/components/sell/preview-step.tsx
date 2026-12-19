import { getMarketConfig } from '@argus/config';
import { formatMoney, parseAmountInput } from '@argus/i18n';
import { money } from '@argus/types';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Step } from '../../lib/quick-listing';
import type { QuickListing } from '../../lib/use-quick-listing';
import { RADIUS, SPACE, TYPE, usePalette } from '../../theme';
import { Body, Heading, Notice } from '../ui';

/** Ön izleme: kapak, başlık, fiyat, kategori ve konum; her satırdan ilgili adıma dönülür. */
export function PreviewStep({ flow }: { readonly flow: QuickListing }) {
  const { t } = useTranslation();
  const palette = usePalette();
  const { draft, market, locale } = flow;
  const currency = getMarketConfig(market).currency;
  const price = parseAmountInput(draft.priceText.trim(), currency, locale);
  const cover = draft.photos[0];

  return (
    <View style={styles.step} testID="sell-step-preview">
      <Heading>{t('sell.preview.title')}</Heading>
      {cover ? <Image source={{ uri: cover.uri }} style={styles.cover} contentFit="cover" /> : null}
      <Text style={[TYPE.heading, { color: palette.foreground }]}>{draft.title.trim()}</Text>
      {price !== null ? (
        <Text style={[TYPE.title, { color: palette.primary }]} testID="sell-preview-price">
          {formatMoney(money(price, currency), locale)}
        </Text>
      ) : null}
      <Row
        flow={flow}
        step="photos"
        label={t('sell.preview.photos')}
        value={t('sell.preview.photoCount', { count: draft.photos.length })}
      />
      {draft.category ? (
        <Row
          flow={flow}
          step="details"
          label={t('sell.details.category')}
          value={[...draft.category.parents, draft.category.name].join(' › ')}
        />
      ) : null}
      {draft.place ? (
        <Row
          flow={flow}
          step="location"
          label={t('sell.location.title')}
          value={draft.place.name}
        />
      ) : null}
      {draft.safePayment ? <Notice tone="success">{t('sell.preview.safePay')}</Notice> : null}
      <Body muted>{t('sell.preview.hint')}</Body>
    </View>
  );
}

function Row({
  flow,
  step,
  label,
  value,
}: {
  readonly flow: QuickListing;
  readonly step: Step;
  readonly label: string;
  readonly value: string;
}) {
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
      onPress={() => flow.goTo(step)}
      style={[styles.row, { borderBottomColor: palette.border }]}
      testID={`sell-preview-${step}`}
    >
      <Text style={[TYPE.small, { color: palette.mutedForeground }]}>{label}</Text>
      <Text style={[TYPE.body, { color: palette.foreground }]}>{value}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  step: { gap: SPACE.md },
  cover: { width: '100%', aspectRatio: 4 / 3, borderRadius: RADIUS.md },
  row: { gap: SPACE.xs, paddingVertical: SPACE.sm, borderBottomWidth: StyleSheet.hairlineWidth },
});
