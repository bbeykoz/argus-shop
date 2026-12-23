import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ListingCardView } from '../components/listing-card';
import { ListingGrid } from '../components/listing-grid';
import { SaveSearchSheet } from '../components/save-search-sheet';
import { FilterSheet, SortSheet } from '../components/search-sheets';
import type { Suggestions } from '../lib/api/listing-types';
import { usePreferences } from '../lib/preferences';
import { applyLocation, type LocationProblem } from '../components/location-filter';
import { requestLocation } from '../lib/location';
import {
  activeFilterCount,
  availableSorts,
  filtersFromParams,
  withCategory,
  type SearchFilters,
} from '../lib/search';
import { useSearch } from '../lib/use-search';
import { useSession } from '../lib/session';
import { MIN_TOUCH, RADIUS, SPACE, TYPE, usePalette } from '../theme';

const SUGGEST_DELAY_MS = 250;

/** Arama: kelime ve öneriler, sonsuz kaydırmalı sonuçlar, sıralama ve süzgeçler. */
export default function SearchScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams();
  const palette = usePalette();
  const { market, suggestedMarket } = usePreferences();
  const [filters, setFilters] = useState<SearchFilters>(() => filtersFromParams(params));
  const [text, setText] = useState(filters.q ?? '');
  const [focused, setFocused] = useState(!filters.q && !filters.category);
  const [sheet, setSheet] = useState<'sort' | 'filters' | 'save' | null>(null);
  const [locationProblem, setLocationProblem] = useState<LocationProblem | null>(null);
  const nearby = params.nearby === '1';
  const [locating, setLocating] = useState(nearby);
  const search = useSearch(filters, !locating);

  // Keşfet'teki "Yakınımdakiler" dokunuşu: izin burada istenir; olmazsa süzgeç sayfası il/ilçe
  // seçimiyle açılır.
  useEffect(() => {
    if (!nearby) return;
    let live = true;
    void requestLocation().then((result) => {
      if (!live) return;
      const next = applyLocation({ ...filters, sort: 'nearest' }, result);
      if (typeof next === 'string') {
        setLocationProblem(next);
        setSheet('filters');
      } else {
        setFilters(next);
      }
      setLocating(false);
    });
    return () => {
      live = false;
    };
    // Yalnızca açılışta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const suggestions = useSuggestions(focused ? text : '');
  const filterCount = activeFilterCount(filters);

  const submit = (q: string) => {
    const trimmed = q.trim();
    const { q: _q, ...rest } = filters;
    setFilters(trimmed ? { ...rest, q: trimmed } : rest);
    setText(trimmed);
    setFocused(false);
  };

  const header = (
    <View style={styles.header}>
      <View style={styles.bar}>
        <Text
          style={[TYPE.small, styles.flex, { color: palette.mutedForeground }]}
          testID="search-total"
        >
          {search.total === null
            ? null
            : t('search.total', { count: search.total, category: filters.category?.name ?? '' })}
        </Text>
        <ToolButton
          icon="swap-vertical-outline"
          label={t('search.sort.button')}
          onPress={() => setSheet('sort')}
          testID="search-sort"
        />
        <ToolButton
          icon="options-outline"
          label={
            filterCount > 0
              ? t('search.filters.buttonCount', { count: filterCount })
              : t('search.filters.button')
          }
          onPress={() => setSheet('filters')}
          testID="search-filters"
        />
        <ToolButton
          icon="bookmark-outline"
          label={t('savedSearches.save')}
          onPress={() => setSheet('save')}
          testID="search-save"
          iconOnly
        />
      </View>
      {search.promoted.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.promoted}
        >
          {search.promoted.map((card) => (
            <View key={card.id} style={styles.promotedCard}>
              <ListingCardView card={card} />
            </View>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView
      style={[styles.flex, { backgroundColor: palette.background }]}
      edges={['top', 'left', 'right']}
    >
      <View style={[styles.inputRow, { borderBottomColor: palette.border }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('nav.back')}
          onPress={() => router.back()}
          hitSlop={8}
          style={styles.icon}
        >
          <Ionicons name="chevron-back" size={24} color={palette.foreground} />
        </Pressable>
        <TextInput
          accessibilityLabel={t('search.placeholder')}
          placeholder={t('search.placeholder')}
          placeholderTextColor={palette.mutedForeground}
          value={text}
          onChangeText={setText}
          onFocus={() => setFocused(true)}
          onSubmitEditing={() => submit(text)}
          returnKeyType="search"
          autoFocus={focused}
          autoCorrect={false}
          maxLength={200}
          testID="search-input"
          style={[
            TYPE.body,
            styles.input,
            {
              color: palette.foreground,
              backgroundColor: palette.card,
              borderColor: palette.input,
            },
          ]}
        />
      </View>
      {focused && (suggestions.categories.length > 0 || suggestions.queries.length > 0) ? (
        <ScrollView keyboardShouldPersistTaps="handled" testID="search-suggestions">
          {suggestions.categories.map((category) => (
            <SuggestionRow
              key={category.id}
              icon="pricetag-outline"
              label={t('search.inCategory', { category: category.name })}
              detail={category.parents?.join(' › ')}
              onPress={() => {
                setText('');
                const { q: _q, ...rest } = filters;
                setFilters(withCategory(rest, { id: category.id, name: category.name }));
                setFocused(false);
              }}
            />
          ))}
          {suggestions.queries.map((query) => (
            <SuggestionRow
              key={query}
              icon="search-outline"
              label={query}
              onPress={() => submit(query)}
            />
          ))}
        </ScrollView>
      ) : (
        <ListingGrid
          testID="search-results"
          items={search.items}
          header={header}
          loading={locating || search.status === 'loading'}
          loadingMore={search.status === 'loadingMore'}
          refreshing={search.status === 'refreshing'}
          error={search.error}
          emptyText={t('search.empty')}
          onRefresh={search.refresh}
          onEndReached={search.loadMore}
          onRetry={search.retry}
        />
      )}
      <SortSheet
        visible={sheet === 'sort'}
        value={filters.sort ?? 'recommended'}
        sorts={availableSorts(filters)}
        onSelect={(sort) => {
          setFilters({ ...filters, sort });
          setSheet(null);
        }}
        onClose={() => setSheet(null)}
      />
      <SaveSearchSheet
        visible={sheet === 'save'}
        filters={filters}
        onClose={() => setSheet(null)}
      />
      <FilterSheet
        visible={sheet === 'filters'}
        filters={filters}
        facets={search.facets}
        market={market ?? suggestedMarket}
        locationProblem={locationProblem}
        onApply={(next) => {
          setFilters(next);
          setLocationProblem(null);
          setSheet(null);
        }}
        onClose={() => {
          setLocationProblem(null);
          setSheet(null);
        }}
      />
    </SafeAreaView>
  );
}

/** Yazarken öneriler (kısa bekleme ile; boş metinde istek yok). */
function useSuggestions(text: string): Suggestions {
  const { api } = useSession();
  const [value, setValue] = useState<Suggestions>({ categories: [], queries: [] });
  const latest = useRef(0);
  const q = text.trim();

  useEffect(() => {
    const id = ++latest.current;
    if (!q) {
      setValue({ categories: [], queries: [] });
      return;
    }
    const timer = setTimeout(() => {
      void api
        .request<Suggestions>(`/v1/search/suggest?q=${encodeURIComponent(q.slice(0, 100))}`, {
          auth: false,
        })
        .then((result) => {
          if (id === latest.current && result.ok) setValue(result.data);
        });
    }, SUGGEST_DELAY_MS);
    return () => clearTimeout(timer);
  }, [api, q]);

  return useMemo(() => value, [value]);
}

function SuggestionRow({
  icon,
  label,
  detail,
  onPress,
}: {
  readonly icon: 'pricetag-outline' | 'search-outline';
  readonly label: string;
  readonly detail?: string | undefined;
  readonly onPress: () => void;
}) {
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[styles.suggestion, { borderBottomColor: palette.border }]}
    >
      <Ionicons name={icon} size={18} color={palette.mutedForeground} />
      <View style={styles.flex}>
        <Text style={[TYPE.body, { color: palette.foreground }]} numberOfLines={1}>
          {label}
        </Text>
        {detail ? (
          <Text style={[TYPE.small, { color: palette.mutedForeground }]} numberOfLines={1}>
            {detail}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

function ToolButton({
  icon,
  label,
  onPress,
  testID,
  iconOnly = false,
}: {
  readonly icon: 'swap-vertical-outline' | 'options-outline' | 'bookmark-outline';
  readonly label: string;
  readonly onPress: () => void;
  readonly testID: string;
  /** Dar satırda yalnızca simge; ad erişilebilirlik etiketinde kalır. */
  readonly iconOnly?: boolean;
}) {
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      testID={testID}
      style={[styles.tool, { borderColor: palette.input, backgroundColor: palette.card }]}
    >
      <Ionicons name={icon} size={16} color={palette.foreground} />
      {iconOnly ? null : <Text style={[TYPE.small, { color: palette.foreground }]}>{label}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.sm,
    padding: SPACE.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  icon: { width: 32, alignItems: 'center' },
  input: {
    flex: 1,
    minHeight: MIN_TOUCH,
    borderWidth: 1,
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACE.lg,
  },
  header: { gap: SPACE.md },
  bar: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm },
  tool: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.xs,
    paddingHorizontal: SPACE.md,
    borderWidth: 1,
    borderRadius: RADIUS.full,
  },
  promoted: { gap: SPACE.md },
  promotedCard: { width: 150 },
  suggestion: {
    minHeight: MIN_TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.md,
    paddingHorizontal: SPACE.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
