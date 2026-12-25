import Ionicons from '@expo/vector-icons/Ionicons';
import { formatNumber } from '@argus/i18n';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { AttributeDef, AttributeOption } from '../../lib/api/sell-types';
import { setFormValue, visibleDefs, type AttributeForm } from '../../lib/attribute-form';
import { usePreferences } from '../../lib/preferences';
import { useSession } from '../../lib/session';
import { MIN_TOUCH, RADIUS, SPACE, TYPE, usePalette } from '../../theme';
import { Chip } from '../chip';
import { Sheet } from '../search-sheets';
import { TextField } from '../ui';

/** Seçenek sayısı bunu aşarsa seçim aranabilir listede yapılır. */
const CHIP_LIMIT = 8;
const BOOLEAN_VALUES = { yes: 'true', no: 'false' } as const;
const BOOLEAN_CHOICES = Object.keys(BOOLEAN_VALUES) as (keyof typeof BOOLEAN_VALUES)[];

/**
 * Kategorinin alanları (ilan formu). Seçenekleri az olan seçimli alan düğmelerle, çok olan
 * aranabilir listeyle seçilir; bağımlı alanın seçenekleri üst seçime göre istenir.
 */
export function AttributeFields({
  categoryId,
  defs,
  form,
  errors,
  onChange,
}: {
  readonly categoryId: string;
  readonly defs: readonly AttributeDef[];
  readonly form: AttributeForm;
  readonly errors: (key: string) => string | undefined;
  readonly onChange: (form: AttributeForm) => void;
}) {
  const { t } = useTranslation();
  const { locale } = usePreferences();
  const set = (key: string, value: string | readonly string[]) =>
    onChange(setFormValue(defs, form, key, value));

  return (
    <>
      {visibleDefs(defs, form).map((def) => {
        const label = `${def.name}${def.unit ? ` (${def.unit})` : ''}${def.required ? '' : ` ${t('sell.details.optional')}`}`;
        const error = errors(`attributes.${def.key}`);
        const value = form[def.key];
        const text = typeof value === 'string' ? value : '';
        const testID = `sell-attr-${def.key}`;
        switch (def.type) {
          case 'NUMBER': {
            const range =
              def.min !== null && def.max !== null
                ? t('sell.details.range', {
                    min: formatNumber(def.min, locale),
                    max: formatNumber(def.max, locale),
                  })
                : (def.hint ?? undefined);
            return (
              <TextField
                key={def.key}
                label={label}
                value={text}
                onChangeText={(next) => set(def.key, next)}
                keyboardType="decimal-pad"
                placeholder={range}
                error={error}
                testID={testID}
              />
            );
          }
          case 'TEXT':
          case 'DATE':
            return (
              <TextField
                key={def.key}
                label={label}
                value={text}
                onChangeText={(next) => set(def.key, next)}
                maxLength={def.maxLength ?? 200}
                placeholder={
                  def.type === 'DATE' ? t('sell.details.datePlaceholder') : (def.hint ?? undefined)
                }
                keyboardType={def.type === 'DATE' ? 'numbers-and-punctuation' : 'default'}
                error={error}
                testID={testID}
              />
            );
          case 'BOOLEAN':
            return (
              <Group key={def.key} label={label} error={error} testID={testID}>
                {BOOLEAN_CHOICES.map((choice) => (
                  <Chip
                    key={choice}
                    label={t(`search.filters.${choice}`)}
                    active={text === BOOLEAN_VALUES[choice]}
                    onPress={() =>
                      set(def.key, text === BOOLEAN_VALUES[choice] ? '' : BOOLEAN_VALUES[choice])
                    }
                    testID={`${testID}-${choice}`}
                  />
                ))}
              </Group>
            );
          case 'MULTISELECT': {
            const chosen = Array.isArray(value) ? (value as readonly string[]) : [];
            return (
              <Group key={def.key} label={label} error={error} testID={testID}>
                {def.options.map((option) => (
                  <Chip
                    key={option.value}
                    label={option.label}
                    active={chosen.includes(option.value)}
                    onPress={() =>
                      set(
                        def.key,
                        chosen.includes(option.value)
                          ? chosen.filter((v) => v !== option.value)
                          : [...chosen, option.value],
                      )
                    }
                    testID={`${testID}-${option.value}`}
                  />
                ))}
              </Group>
            );
          }
          case 'SELECT':
            return (
              <SelectField
                key={def.key}
                categoryId={categoryId}
                def={def}
                label={label}
                value={text}
                parentValue={
                  def.dependsOn ? (form[def.dependsOn] as string | undefined) : undefined
                }
                error={error}
                onChange={(next) => set(def.key, next)}
                testID={testID}
              />
            );
        }
      })}
    </>
  );
}

function Group({
  label,
  error,
  testID,
  children,
}: {
  readonly label: string;
  readonly error: string | undefined;
  readonly testID: string;
  readonly children: React.ReactNode;
}) {
  const palette = usePalette();
  return (
    <View style={styles.group} testID={testID}>
      <Text style={[TYPE.label, { color: palette.foreground }]}>{label}</Text>
      <View style={styles.chips}>{children}</View>
      {error ? <Text style={[TYPE.small, { color: palette.danger }]}>{error}</Text> : null}
    </View>
  );
}

/**
 * Bağımlı alanın seçenekleri: `/attributes/:key/options?parent=` (üst seçim değişince).
 * `null`: yükleniyor; `'failed'`: alınamadı, `retry` ile yeniden istenir.
 */
function useOptions(
  categoryId: string,
  def: AttributeDef,
  parentValue: string | undefined,
): { readonly options: readonly AttributeOption[] | null | 'failed'; readonly retry: () => void } {
  const { api } = useSession();
  const [options, setOptions] = useState<readonly AttributeOption[] | null | 'failed'>(
    def.dependsOn ? null : def.options,
  );
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!def.dependsOn) return;
    setOptions(null);
    if (!parentValue) return;
    let live = true;
    void api
      .request<AttributeOption[]>(
        `/v1/categories/${categoryId}/attributes/${def.key}/options?parent=${encodeURIComponent(parentValue)}`,
        { auth: false },
      )
      .then((result) => {
        if (live) setOptions(result.ok ? result.data : 'failed');
      });
    return () => {
      live = false;
    };
  }, [api, attempt, categoryId, def.dependsOn, def.key, parentValue]);
  return { options, retry: () => setAttempt((n) => n + 1) };
}

function SelectField({
  categoryId,
  def,
  label,
  value,
  parentValue,
  error,
  onChange,
  testID,
}: {
  readonly categoryId: string;
  readonly def: AttributeDef;
  readonly label: string;
  readonly value: string;
  readonly parentValue: string | undefined;
  readonly error: string | undefined;
  readonly onChange: (value: string) => void;
  readonly testID: string;
}) {
  const { t } = useTranslation();
  const palette = usePalette();
  const { options: loaded, retry } = useOptions(categoryId, def, parentValue);
  const options = loaded === 'failed' ? null : loaded;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const shown = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return (options ?? []).filter((o) => !needle || o.label.toLocaleLowerCase().includes(needle));
  }, [options, query]);

  if (loaded === 'failed') {
    return (
      <Group label={label} error={t('sell.details.optionsFailed')} testID={testID}>
        <Chip label={t('states.retry')} active={false} onPress={retry} testID={`${testID}-retry`} />
      </Group>
    );
  }
  // Seçeneği olmayan isteğe bağlı alan gösterilmez (modeli listelenmeyen seri).
  if (options?.length === 0 && !def.required) return null;
  if (options && options.length <= CHIP_LIMIT) {
    return (
      <Group label={label} error={error} testID={testID}>
        {options.map((option) => (
          <Chip
            key={option.value}
            label={option.label}
            active={value === option.value}
            onPress={() => onChange(value === option.value ? '' : option.value)}
            testID={`${testID}-${option.value}`}
          />
        ))}
      </Group>
    );
  }

  const selected = options?.find((o) => o.value === value)?.label;
  return (
    <View style={styles.group}>
      <Text style={[TYPE.label, { color: palette.foreground }]}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => setOpen(true)}
        disabled={!options}
        testID={testID}
        style={[
          styles.select,
          { backgroundColor: palette.card, borderColor: error ? palette.danger : palette.input },
        ]}
      >
        <Text
          style={[
            TYPE.body,
            styles.flex,
            { color: selected ? palette.foreground : palette.mutedForeground },
          ]}
        >
          {selected ?? t('sell.details.choose')}
        </Text>
        <Ionicons name="chevron-down" size={18} color={palette.mutedForeground} />
      </Pressable>
      {error ? <Text style={[TYPE.small, { color: palette.danger }]}>{error}</Text> : null}
      <Sheet
        visible={open}
        title={def.name}
        onClose={() => setOpen(false)}
        testID={`${testID}-sheet`}
      >
        <TextInput
          accessibilityLabel={t('sell.details.searchOption')}
          placeholder={t('sell.details.searchOption')}
          placeholderTextColor={palette.mutedForeground}
          value={query}
          onChangeText={setQuery}
          style={[
            TYPE.body,
            styles.select,
            {
              color: palette.foreground,
              backgroundColor: palette.card,
              borderColor: palette.input,
            },
          ]}
          testID={`${testID}-search`}
        />
        {shown.map((option) => (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ selected: option.value === value }}
            onPress={() => {
              onChange(option.value);
              setOpen(false);
              setQuery('');
            }}
            style={styles.option}
            testID={`${testID}-${option.value}`}
          >
            <Text
              style={[
                TYPE.body,
                { color: palette.foreground },
                option.value === value && styles.bold,
              ]}
            >
              {option.label}
            </Text>
          </Pressable>
        ))}
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  group: { gap: SPACE.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm },
  select: {
    minHeight: MIN_TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACE.md,
  },
  option: { minHeight: MIN_TOUCH, justifyContent: 'center' },
  bold: { fontWeight: '700' },
});
