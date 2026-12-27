import { getMarketConfig } from '@argus/config';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text } from 'react-native';
import { Button, Card, Loading, Notice, Screen } from '../../components/ui';
import type { CategoryNode } from '../../lib/api/listing-types';
import { findCategory, loadCategories } from '../../lib/catalog';
import { usePreferences } from '../../lib/preferences';
import { filtersToParams } from '../../lib/search';
import { useSession } from '../../lib/session';
import { MIN_TOUCH, SPACE, TYPE, usePalette } from '../../theme';

/** Kategori: alt kategoriler ve bu kategorideki tüm ilanlar. */
export default function CategoryScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api } = useSession();
  const { market, suggestedMarket, locale } = usePreferences();
  const palette = usePalette();
  const [state, setState] = useState<{ node: CategoryNode | null; failed: boolean } | null>(null);

  useEffect(() => {
    let active = true;
    void loadCategories(api, market ?? suggestedMarket, locale).then((tree) => {
      if (!active) return;
      setState({ node: tree ? (findCategory(tree, id)?.node ?? null) : null, failed: !tree });
    });
    return () => {
      active = false;
    };
  }, [api, id, market, suggestedMarket, locale]);

  if (!state) return <Loading />;
  const { node } = state;
  if (!node) {
    return (
      <Screen>
        <Notice tone="error">
          {state.failed ? t('states.error') : t('discover.categoryMissing')}
        </Notice>
      </Screen>
    );
  }

  const showAll = () =>
    router.push({
      pathname: '/search',
      params: filtersToParams({ category: { id: node.id, name: node.name } }),
    });

  return (
    <Screen testID="category-screen">
      <Stack.Screen options={{ title: node.name }} />
      <Button
        label={t('discover.allIn', { category: node.name })}
        onPress={showAll}
        testID="category-all"
      />
      {node.key === getMarketConfig(market ?? suggestedMarket).ads.digitalRoot ? (
        <Button
          label={t('games.title')}
          variant="secondary"
          onPress={() => router.push('/games')}
          testID="category-games"
        />
      ) : null}
      {node.children.length > 0 ? (
        <Card>
          {node.children.map((child) => (
            <Pressable
              key={child.id}
              accessibilityRole="button"
              accessibilityLabel={child.name}
              onPress={() =>
                child.children.length > 0
                  ? router.push({ pathname: '/category/[id]', params: { id: child.id } })
                  : router.push({
                      pathname: '/search',
                      params: filtersToParams({ category: { id: child.id, name: child.name } }),
                    })
              }
              testID={`category-child-${child.key}`}
              style={styles.row}
            >
              <Text style={[TYPE.body, styles.name, { color: palette.foreground }]}>
                {child.name}
              </Text>
              <Ionicons name="chevron-forward" size={18} color={palette.mutedForeground} />
            </Pressable>
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', gap: SPACE.sm },
  name: { flex: 1 },
});
