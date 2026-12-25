import { formatNumber, parseNumberInput } from '@argus/i18n';
import type { Locale } from '@argus/types';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import type { FacetView } from '../lib/api/listing-types';
import { matchesOption } from '../lib/option-search';
import { usePreferences } from '../lib/preferences';
import {
  setAttribute,
  toggleValue,
  visibleFacets,
  type AttributeFilter,
  type AttributeFilters,
} from '../lib/search';
import { SPACE, TYPE, usePalette } from '../theme';
import { Chip } from './chip';
import { Button, TextField } from './ui';

/** Bu kadar seçenekten fazlası "Tümünü göster" ile açılır. */
export const OPTION_LIMIT = 8;

/** Evet/hayır alanının API değerleri. */
const BOOLEAN_VALUES = { yes: 'true', no: 'false' } as const;

/** Sayı alanlarında kullanıcının yazdığı metin (uygulanana kadar). */
export type NumberTexts = Readonly<Record<string, { readonly min: string; readonly max: string }>>;

const parse = (text: string, locale: Locale) =>
  text.trim() ? (parseNumberInput(text, locale) ?? null) : undefined;

/** Yazılan sayıları alan süzgeçlerine katar; anlaşılmayan metin `invalid` listesine girer. */
export function applyNumberTexts(
  attributes: AttributeFilters | undefined,
  texts: NumberTexts,
  locale: Locale,
): { attributes: AttributeFilters | undefined; invalid: readonly string[] } {
  let next = attributes;
  const invalid: string[] = [];
  for (const [key, text] of Object.entries(texts)) {
    const min = parse(text.min, locale);
    const max = parse(text.max, locale);
    if (min === null || max === null || (min !== undefined && max !== undefined && min > max)) {
      invalid.push(key);
      continue;
    }
    const { min: _min, max: _max, ...rest } = next?.[key] ?? {};
    const filter: AttributeFilter = {
      ...rest,
      ...(min !== undefined ? { min } : {}),
      ...(max !== undefined ? { max } : {}),
    };
    next = setAttribute(next, key, filter, []);
  }
  return { attributes: next, invalid };
}

/** Süzgeç sayfası açılırken sayı alanlarının metinleri. */
export function numberTexts(attributes: AttributeFilters | undefined, locale: Locale): NumberTexts {
  const texts: Record<string, { min: string; max: string }> = {};
  for (const [key, filter] of Object.entries(attributes ?? {})) {
    if (filter.min === undefined && filter.max === undefined) continue;
    texts[key] = {
      min: filter.min === undefined ? '' : formatNumber(filter.min, locale),
      max: filter.max === undefined ? '' : formatNumber(filter.max, locale),
    };
  }
  return texts;
}

/**
 * Kategorinin alan süzgeçleri: seçimli alanlarda çoklu seçim (sonuç sayılarıyla), sayıda
 * en az / en çok, evet/hayırda "Fark etmez / Evet / Hayır". Bağımlı alan üstü seçilince görünür.
 */
export function AttributeFiltersView({
  facets,
  attributes,
  texts,
  invalid,
  onChange,
  onText,
}: {
  readonly facets: readonly FacetView[];
  readonly attributes: AttributeFilters | undefined;
  readonly texts: NumberTexts;
  readonly invalid: readonly string[];
  readonly onChange: (next: AttributeFilters | undefined) => void;
  readonly onText: (key: string, bound: 'min' | 'max', text: string) => void;
}) {
  const { t } = useTranslation();
  const { locale } = usePreferences();
  const palette = usePalette();
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [queries, setQueries] = useState<Readonly<Record<string, string>>>({});

  return (
    <>
      {visibleFacets(facets, attributes).map((facet) => {
        const title = facet.unit ? `${facet.name} (${facet.unit})` : facet.name;
        const heading = <Text style={[TYPE.label, { color: palette.foreground }]}>{title}</Text>;
        if ('min' in facet) {
          const text = texts[facet.key] ?? { min: '', max: '' };
          const placeholder = (value: number | null) =>
            value === null ? undefined : formatNumber(value, locale);
          const error = invalid.includes(facet.key) ? t('search.filters.invalidNumber') : undefined;
          return (
            <View key={facet.key} style={styles.group} testID={`filter-attr-${facet.key}`}>
              {heading}
              <View style={styles.row}>
                <View style={styles.flex}>
                  <TextField
                    label={t('search.filters.min')}
                    value={text.min}
                    placeholder={placeholder(facet.min)}
                    onChangeText={(value) => onText(facet.key, 'min', value)}
                    keyboardType="decimal-pad"
                    error={error}
                    testID={`filter-attr-${facet.key}-min`}
                  />
                </View>
                <View style={styles.flex}>
                  <TextField
                    label={t('search.filters.max')}
                    value={text.max}
                    placeholder={placeholder(facet.max)}
                    onChangeText={(value) => onText(facet.key, 'max', value)}
                    keyboardType="decimal-pad"
                    testID={`filter-attr-${facet.key}-max`}
                  />
                </View>
              </View>
            </View>
          );
        }
        const selected = attributes?.[facet.key]?.values ?? [];
        if (facet.type === 'BOOLEAN') {
          const choices = [
            { value: undefined, label: t('search.filters.any') },
            { value: BOOLEAN_VALUES.yes, label: t('search.filters.yes') },
            { value: BOOLEAN_VALUES.no, label: t('search.filters.no') },
          ];
          return (
            <View key={facet.key} style={styles.group} testID={`filter-attr-${facet.key}`}>
              {heading}
              <View style={styles.chips} accessibilityRole="radiogroup">
                {choices.map((choice) => (
                  <Chip
                    key={choice.value ?? 'any'}
                    label={choice.label}
                    active={
                      choice.value === undefined
                        ? selected.length === 0
                        : selected[0] === choice.value
                    }
                    onPress={() =>
                      onChange(
                        setAttribute(
                          attributes,
                          facet.key,
                          { values: choice.value ? [choice.value] : [] },
                          facets,
                        ),
                      )
                    }
                    testID={`filter-attr-${facet.key}-${choice.value ?? 'any'}`}
                  />
                ))}
              </View>
            </View>
          );
        }
        // Seçili olup bu sonuçlarda kalmayan değerler de gösterilir (kaldırılabilsin).
        const known = new Set(facet.buckets.map((b) => b.value));
        const options = [
          ...selected
            .filter((value) => !known.has(value))
            .map((value) => ({ value, label: value, count: null as number | null })),
          ...facet.buckets.map((b) => ({
            value: b.value,
            label: b.label ?? b.value,
            count: b.count,
          })),
        ];
        const open = expanded.has(facet.key);
        const query = open ? (queries[facet.key] ?? '') : '';
        const shown = open
          ? options.filter((option) => matchesOption(option, query))
          : options.slice(0, OPTION_LIMIT);
        return (
          <View key={facet.key} style={styles.group} testID={`filter-attr-${facet.key}`}>
            {heading}
            {open ? (
              <TextField
                label={t('sell.details.searchOption')}
                value={query}
                onChangeText={(value) =>
                  setQueries((current) => ({ ...current, [facet.key]: value }))
                }
                autoCorrect={false}
                testID={`filter-attr-${facet.key}-search`}
              />
            ) : null}
            <View style={styles.chips}>
              {shown.map((option) => (
                <Chip
                  key={option.value}
                  label={
                    option.count === null
                      ? option.label
                      : t('search.filters.count', { name: option.label, count: option.count })
                  }
                  active={selected.includes(option.value)}
                  onPress={() => onChange(toggleValue(attributes, facet.key, option.value, facets))}
                  testID={`filter-attr-${facet.key}-${option.value}`}
                />
              ))}
            </View>
            {options.length > OPTION_LIMIT ? (
              <Button
                label={
                  open
                    ? t('search.filters.showLess')
                    : t('search.filters.showAll', { count: options.length })
                }
                variant="link"
                onPress={() =>
                  setExpanded((current) => {
                    const next = new Set(current);
                    if (open) next.delete(facet.key);
                    else next.add(facet.key);
                    return next;
                  })
                }
                testID={`filter-attr-${facet.key}-more`}
              />
            ) : null}
          </View>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  group: { gap: SPACE.sm },
  row: { flexDirection: 'row', gap: SPACE.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm },
});
