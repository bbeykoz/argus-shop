import { getMarketConfig } from '@argus/config';
import { formatAmountInput, parseAmountInput } from '@argus/i18n';
import type { Market } from '@argus/types';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { SearchResult } from '../lib/api/listing-types';
import { usePreferences } from '../lib/preferences';
import { SORTS, type SearchFilters, type Sort } from '../lib/search';
import { MIN_TOUCH, SPACE, TYPE, usePalette } from '../theme';
import { Button, Heading, TextField, Toggle } from './ui';

function Sheet({
  visible,
  title,
  onClose,
  children,
  testID,
}: {
  readonly visible: boolean;
  readonly title: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
  readonly testID: string;
}) {
  const palette = usePalette();
  const { t } = useTranslation();
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={[styles.sheet, { backgroundColor: palette.background }]} testID={testID}>
        <View style={styles.sheetHeader}>
          <Heading>{title}</Heading>
          <Button label={t('search.close')} variant="link" onPress={onClose} />
        </View>
        <ScrollView contentContainerStyle={styles.sheetBody} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

export function SortSheet({
  visible,
  value,
  onSelect,
  onClose,
}: {
  readonly visible: boolean;
  readonly value: Sort;
  readonly onSelect: (sort: Sort) => void;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation();
  const palette = usePalette();
  return (
    <Sheet visible={visible} title={t('search.sort.title')} onClose={onClose} testID="sort-sheet">
      <View accessibilityRole="radiogroup">
        {SORTS.map((sort) => (
          <Pressable
            key={sort}
            accessibilityRole="radio"
            accessibilityState={{ selected: sort === value }}
            onPress={() => onSelect(sort)}
            testID={`sort-${sort}`}
            style={styles.option}
          >
            <Text
              style={[TYPE.body, { color: palette.foreground }, sort === value && styles.selected]}
            >
              {t(`search.sort.${sort}`)}
            </Text>
          </Pressable>
        ))}
      </View>
    </Sheet>
  );
}

/**
 * Süzgeç sayfası: alt kategori (arama sonucundaki sayımlarla), fiyat aralığı ve seçenekler.
 * Değişiklikler "Sonuçları göster" ile uygulanır.
 */
export function FilterSheet({
  visible,
  filters,
  facets,
  market,
  onApply,
  onClose,
}: {
  readonly visible: boolean;
  readonly filters: SearchFilters;
  readonly facets: SearchResult['facets'] | null;
  readonly market: Market;
  readonly onApply: (filters: SearchFilters) => void;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation();
  const { locale } = usePreferences();
  const palette = usePalette();
  const currency = getMarketConfig(market).currency;
  const format = (value: number | undefined) =>
    value === undefined ? '' : formatAmountInput(value, currency, locale);
  const [draft, setDraft] = useState(filters);
  const [minText, setMinText] = useState(format(filters.priceMin));
  const [maxText, setMaxText] = useState(format(filters.priceMax));
  const [opened, setOpened] = useState(visible);

  // Sayfa her açılışta güncel süzgeçlerle başlar.
  if (visible && !opened) {
    setOpened(true);
    setDraft(filters);
    setMinText(format(filters.priceMin));
    setMaxText(format(filters.priceMax));
  } else if (!visible && opened) {
    setOpened(false);
  }

  const parse = (text: string) =>
    text.trim() ? (parseAmountInput(text, currency, locale) ?? undefined) : undefined;
  const minInvalid = Boolean(minText.trim()) && parse(minText) === undefined;
  const maxInvalid = Boolean(maxText.trim()) && parse(maxText) === undefined;

  const apply = () => {
    const priceMin = parse(minText);
    const priceMax = parse(maxText);
    const { priceMin: _min, priceMax: _max, ...rest } = draft;
    onApply({
      ...rest,
      ...(priceMin !== undefined ? { priceMin } : {}),
      ...(priceMax !== undefined ? { priceMax } : {}),
    });
  };

  const reset = () => {
    setDraft({
      ...(filters.q ? { q: filters.q } : {}),
      ...(filters.sort ? { sort: filters.sort } : {}),
    });
    setMinText('');
    setMaxText('');
  };

  const subcategories = facets?.categories ?? [];

  return (
    <Sheet
      visible={visible}
      title={t('search.filters.title')}
      onClose={onClose}
      testID="filter-sheet"
    >
      {draft.category ? (
        <View style={styles.group}>
          <Text style={[TYPE.label, { color: palette.foreground }]}>
            {t('search.filters.category')}
          </Text>
          <View style={styles.chips}>
            <Chip
              label={draft.category.name || t('search.filters.anyCategory')}
              active
              onPress={() => {
                const { category: _c, ...rest } = draft;
                setDraft(rest);
              }}
              testID="filter-category-clear"
              removable
            />
          </View>
        </View>
      ) : null}
      {subcategories.length > 0 ? (
        <View style={styles.group}>
          <Text style={[TYPE.label, { color: palette.foreground }]}>
            {t('search.filters.subcategory')}
          </Text>
          <View style={styles.chips}>
            {subcategories.map((sub) => (
              <Chip
                key={sub.id}
                label={t('search.filters.count', { name: sub.name, count: sub.count })}
                active={draft.category?.id === sub.id}
                onPress={() => setDraft({ ...draft, category: { id: sub.id, name: sub.name } })}
                testID={`filter-sub-${sub.id}`}
              />
            ))}
          </View>
        </View>
      ) : null}
      <View style={styles.group}>
        <Text style={[TYPE.label, { color: palette.foreground }]}>
          {t('search.filters.price', { currency })}
        </Text>
        <View style={styles.price}>
          <View style={styles.flex}>
            <TextField
              label={t('search.filters.min')}
              value={minText}
              onChangeText={setMinText}
              keyboardType="decimal-pad"
              error={minInvalid ? t('search.filters.invalidPrice') : undefined}
              testID="filter-price-min"
            />
          </View>
          <View style={styles.flex}>
            <TextField
              label={t('search.filters.max')}
              value={maxText}
              onChangeText={setMaxText}
              keyboardType="decimal-pad"
              error={maxInvalid ? t('search.filters.invalidPrice') : undefined}
              testID="filter-price-max"
            />
          </View>
        </View>
      </View>
      <Toggle
        label={t('search.filters.safePay')}
        value={Boolean(draft.safePay)}
        onChange={(on) => setDraft({ ...draft, safePay: on || undefined })}
        testID="filter-safe-pay"
      />
      <Toggle
        label={t('search.filters.photos')}
        value={Boolean(draft.photos)}
        onChange={(on) => setDraft({ ...draft, photos: on || undefined })}
        testID="filter-photos"
      />
      <Toggle
        label={t('search.filters.business')}
        value={Boolean(draft.business)}
        onChange={(on) => setDraft({ ...draft, business: on || undefined })}
        testID="filter-business"
      />
      <Button
        label={t('search.filters.apply')}
        onPress={apply}
        disabled={minInvalid || maxInvalid}
        testID="filter-apply"
      />
      <Button
        label={t('search.filters.reset')}
        variant="secondary"
        onPress={reset}
        testID="filter-reset"
      />
    </Sheet>
  );
}

function Chip({
  label,
  active,
  onPress,
  testID,
  removable,
}: {
  readonly label: string;
  readonly active: boolean;
  readonly onPress: () => void;
  readonly testID: string;
  readonly removable?: boolean;
}) {
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={label}
      onPress={onPress}
      testID={testID}
      style={[
        styles.chip,
        {
          backgroundColor: active ? palette.primary : palette.card,
          borderColor: active ? palette.primary : palette.input,
        },
      ]}
    >
      <Text
        style={[TYPE.small, { color: active ? palette.primaryForeground : palette.foreground }]}
      >
        {removable ? `${label}  ✕` : label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  sheet: { flex: 1 },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: SPACE.lg,
    paddingTop: SPACE.lg,
  },
  sheetBody: { padding: SPACE.lg, gap: SPACE.lg },
  option: { minHeight: MIN_TOUCH, justifyContent: 'center' },
  selected: { fontWeight: '700' },
  group: { gap: SPACE.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm },
  chip: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: SPACE.md,
    borderRadius: 999,
    borderWidth: 1,
  },
  price: { flexDirection: 'row', gap: SPACE.md },
});
