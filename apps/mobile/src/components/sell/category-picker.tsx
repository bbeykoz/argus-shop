import { withoutStoreOnly } from '@argus/config';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { CategoryNode, Suggestions } from '../../lib/api/listing-types';
import { findCategory, loadCategories } from '../../lib/catalog';
import { usePreferences } from '../../lib/preferences';
import { isMobileType, type DraftCategory } from '../../lib/quick-listing';
import { useSession } from '../../lib/session';
import { MIN_TOUCH, RADIUS, SPACE, TYPE, usePalette } from '../../theme';
import { Sheet } from '../search-sheets';
import { Button, Loading } from '../ui';

const SEARCH_DELAY_MS = 250;

export type PickedCategory = Omit<DraftCategory, 'keys'>;

/**
 * Kategori seçimi: adla arama (`/v1/search/suggest`) veya ağaçta gezinme. Yalnızca yaprak
 * kategori seçilir; dijital ürün ve iş kategorileri "sitede" etiketiyle gösterilir.
 */
export function CategoryPicker({
  visible,
  initialQuery,
  onPick,
  onClose,
}: {
  readonly visible: boolean;
  readonly initialQuery: string;
  readonly onPick: (category: PickedCategory) => void;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation();
  const palette = usePalette();
  const { api } = useSession();
  const { market, suggestedMarket, locale } = usePreferences();
  const [tree, setTree] = useState<readonly CategoryNode[] | null>(null);
  const [path, setPath] = useState<readonly CategoryNode[]>([]);
  const [query, setQuery] = useState(initialQuery);
  const [found, setFound] = useState<Suggestions['categories']>([]);

  useEffect(() => {
    if (!visible) return;
    setQuery(initialQuery);
    setPath([]);
    // Yalnızca mağazaların ilan verdiği kategoriler uygulamada yok: mağaza ürünü sitede girilir.
    void loadCategories(api, market ?? suggestedMarket, locale).then((loaded) =>
      setTree(loaded && withoutStoreOnly(loaded)),
    );
  }, [visible, initialQuery, api, market, suggestedMarket, locale]);

  useEffect(() => {
    const q = query.trim();
    if (!visible || q.length < 2) {
      setFound([]);
      return;
    }
    let live = true;
    const timer = setTimeout(() => {
      void api
        .request<Suggestions>(`/v1/search/suggest?q=${encodeURIComponent(q.slice(0, 100))}`, {
          auth: false,
        })
        .then((result) => {
          if (live && result.ok) setFound(result.data.categories);
        });
    }, SEARCH_DELAY_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [api, query, visible]);

  const choose = (node: CategoryNode, parents: readonly string[]) => {
    if (node.children.length > 0) {
      setQuery('');
      setPath([...(tree ? (findCategory(tree, node.id)?.path ?? [node]) : [node])]);
      return;
    }
    onPick({
      id: node.id,
      name: node.name,
      parents,
      listingType: node.listingType as PickedCategory['listingType'],
    });
  };

  const level = path.length > 0 ? path[path.length - 1]!.children : (tree ?? []);
  const searching = query.trim().length >= 2;

  return (
    <Sheet
      visible={visible}
      title={t('sell.category.title')}
      onClose={onClose}
      testID="category-picker"
    >
      <TextInput
        accessibilityLabel={t('sell.category.search')}
        placeholder={t('sell.category.search')}
        placeholderTextColor={palette.mutedForeground}
        value={query}
        onChangeText={setQuery}
        autoCorrect={false}
        style={[
          TYPE.body,
          styles.input,
          { color: palette.foreground, backgroundColor: palette.card, borderColor: palette.input },
        ]}
        testID="category-search"
      />
      {!tree ? <Loading /> : null}
      {tree && searching
        ? found.map((category) => {
            const node = findCategory(tree, category.id);
            if (!node) return null;
            return (
              <Row
                key={category.id}
                node={node.node}
                detail={category.parents?.join(' › ')}
                onPress={() =>
                  choose(
                    node.node,
                    node.path.slice(0, -1).map((c) => c.name),
                  )
                }
              />
            );
          })
        : null}
      {tree && !searching ? (
        <>
          {path.length > 0 ? (
            <Button
              label={`‹ ${path.map((c) => c.name).join(' › ')}`}
              variant="link"
              onPress={() => setPath(path.slice(0, -1))}
              testID="category-up"
            />
          ) : null}
          {level.map((node) => (
            <Row
              key={node.id}
              node={node}
              onPress={() =>
                choose(
                  node,
                  path.map((c) => c.name),
                )
              }
            />
          ))}
        </>
      ) : null}
    </Sheet>
  );
}

function Row({
  node,
  detail,
  onPress,
}: {
  readonly node: CategoryNode;
  readonly detail?: string | undefined;
  readonly onPress: () => void;
}) {
  const { t } = useTranslation();
  const palette = usePalette();
  const leaf = node.children.length === 0;
  const web = leaf && !isMobileType(node.listingType as PickedCategory['listingType']);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={node.name}
      onPress={onPress}
      style={[styles.row, { borderBottomColor: palette.border }]}
      testID={`category-option-${node.key}`}
    >
      <View style={styles.flex}>
        <Text style={[TYPE.body, { color: palette.foreground }]}>{node.name}</Text>
        {detail ? (
          <Text style={[TYPE.small, { color: palette.mutedForeground }]}>{detail}</Text>
        ) : null}
      </View>
      {web ? (
        <Text style={[TYPE.small, { color: palette.mutedForeground }]}>
          {t('sell.category.web')}
        </Text>
      ) : null}
      {leaf ? null : <Ionicons name="chevron-forward" size={18} color={palette.mutedForeground} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  input: {
    minHeight: MIN_TOUCH,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACE.md,
  },
  row: {
    minHeight: MIN_TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
