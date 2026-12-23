import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { Body, Button, Card, Heading, Notice, Toggle } from '../components/ui';
import type { SavedSearch } from '../lib/api/profile-types';
import { filtersFromSaved } from '../lib/saved-searches';
import { filtersToParams } from '../lib/search';
import { useSession } from '../lib/session';
import { SPACE, usePalette } from '../theme';

type Load =
  | { readonly status: 'loading' | 'refreshing'; readonly items: readonly SavedSearch[] }
  | { readonly status: 'ready'; readonly items: readonly SavedSearch[] }
  | { readonly status: 'error'; readonly items: readonly SavedSearch[]; readonly message: string };

/** Kayıtlı aramalarım: aramaya git, yeni ilan bildirimi, sil. */
export default function SavedSearchesScreen() {
  const { t } = useTranslation();
  const { api } = useSession();
  const palette = usePalette();
  const [load, setLoad] = useState<Load>({ status: 'loading', items: [] });
  const [problem, setProblem] = useState<string | null>(null);

  const fetchList = useCallback(
    async (mode: 'loading' | 'refreshing') => {
      setLoad((current) => ({ status: mode, items: current.items }));
      const result = await api.request<{ items: SavedSearch[] }>('/v1/me/saved-searches');
      setLoad((current) =>
        result.ok
          ? { status: 'ready', items: result.data.items }
          : { status: 'error', items: current.items, message: result.error.message },
      );
    },
    [api],
  );

  useEffect(() => {
    void fetchList('loading');
  }, [fetchList]);

  const replace = (id: string, change: (item: SavedSearch) => SavedSearch | null) =>
    setLoad((current) => ({
      ...current,
      items: current.items.flatMap((item) => {
        if (item.id !== id) return [item];
        const next = change(item);
        return next ? [next] : [];
      }),
    }));

  // İyimser: anahtar hemen değişir, API reddederse geri alınır.
  const setNotify = async (item: SavedSearch, notify: boolean) => {
    setProblem(null);
    replace(item.id, (current) => ({ ...current, notify }));
    const result = await api.request(`/v1/me/saved-searches/${item.id}`, {
      method: 'PATCH',
      body: { notify },
    });
    if (!result.ok) {
      replace(item.id, (current) => ({ ...current, notify: !notify }));
      setProblem(result.error.message);
    }
  };

  const remove = (item: SavedSearch) =>
    Alert.alert(t('savedSearches.delete'), t('savedSearches.deleteConfirm', { name: item.name }), [
      { text: t('savedSearches.cancel'), style: 'cancel' },
      {
        text: t('savedSearches.delete'),
        style: 'destructive',
        onPress: () => {
          void api
            .request(`/v1/me/saved-searches/${item.id}`, { method: 'DELETE' })
            .then((result) => {
              if (result.ok) replace(item.id, () => null);
              else setProblem(result.error.message);
            });
        },
      },
    ]);

  // İl/ilçe adı kayıtta yok; zinciri sorulur (bulunamazsa adsız süzgeç yine çalışır).
  const open = async (item: SavedSearch) => {
    let placeName: string | null = null;
    if (item.filters.placeId) {
      const chain = await api.request<{ id: string; name: string }[]>(
        `/v1/places/${item.filters.placeId}/chain`,
        { auth: false },
      );
      placeName = chain.ok ? (chain.data.at(-1)?.name ?? null) : null;
    }
    router.push({
      pathname: '/search',
      params: filtersToParams(filtersFromSaved(item, placeName)),
    });
  };

  return (
    <FlatList
      testID="saved-searches-screen"
      data={load.items}
      keyExtractor={(item) => item.id}
      contentContainerStyle={styles.content}
      style={{ backgroundColor: palette.background }}
      refreshControl={
        <RefreshControl
          refreshing={load.status === 'refreshing'}
          onRefresh={() => void fetchList('refreshing')}
          tintColor={palette.primary}
        />
      }
      ListHeaderComponent={
        <View style={styles.header}>
          {load.status === 'error' ? (
            <Notice tone="error" testID="saved-searches-error">
              {load.message}
            </Notice>
          ) : null}
          {problem ? (
            <Notice tone="error" testID="saved-searches-problem">
              {problem}
            </Notice>
          ) : null}
        </View>
      }
      ListEmptyComponent={
        load.status === 'ready' ? (
          <Body muted testID="saved-searches-empty">
            {t('savedSearches.empty')}
          </Body>
        ) : undefined
      }
      renderItem={({ item }) => (
        <Card>
          <Heading>{item.name}</Heading>
          {item.categoryId && !item.category ? (
            <Body muted>{t('savedSearches.categoryGone')}</Body>
          ) : item.category ? (
            <Body muted>{item.category.name}</Body>
          ) : null}
          <Toggle
            label={t('savedSearches.notify')}
            value={item.notify}
            onChange={(value) => void setNotify(item, value)}
            testID={`saved-search-notify-${item.id}`}
          />
          <View style={styles.actions}>
            <Button
              label={t('savedSearches.open')}
              onPress={() => void open(item)}
              testID={`saved-search-open-${item.id}`}
            />
            <Button
              label={t('savedSearches.delete')}
              variant="danger"
              onPress={() => remove(item)}
              testID={`saved-search-delete-${item.id}`}
            />
          </View>
        </Card>
      )}
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: SPACE.md, gap: SPACE.md },
  header: { gap: SPACE.sm },
  actions: { gap: SPACE.sm },
});
