import { localizedUrl } from '@argus/config';
import type { ListingAction, ListingStatus } from '@argus/types';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, FlatList, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Chip } from '../components/chip';
import { StandingBanner } from '../components/standing-banner';
import { Body, Button, Card, Loading, Notice } from '../components/ui';
import type { MyListing, MyListingCounts, Page } from '../lib/api/listing-types';
import { env } from '../lib/env';
import { dateText, priceText } from '../lib/format';
import {
  actionRequest,
  actionTarget,
  myListingActions,
  statusTabs,
  totalCount,
} from '../lib/my-listings';
import { usePreferences } from '../lib/preferences';
import { useSession } from '../lib/session';
import { RADIUS, SPACE, TYPE, usePalette } from '../theme';

interface State {
  readonly items: readonly MyListing[];
  readonly nextCursor: string | null;
  readonly status: 'loading' | 'refreshing' | 'loadingMore' | 'ready' | 'error';
  readonly error: string | null;
}

const INITIAL: State = { items: [], nextCursor: null, status: 'loading', error: null };

type Feedback = { readonly tone: 'success' | 'error'; readonly text: string } | null;

/**
 * İlanlarım (ADR-0092): durum sekmeleri, satır başına ortak kuraldan gelen işlemler. Taslak ve
 * reddedilen ilan hızlı ilan formunda açılır; yayındaki ilanın düzenlemesi sitede yapılır.
 */
export default function MyListingsScreen() {
  const { t } = useTranslation();
  const palette = usePalette();
  const { api, me } = useSession();
  const { market, suggestedMarket, locale } = usePreferences();
  const currentMarket = me?.market ?? market ?? suggestedMarket;
  const [tab, setTab] = useState<ListingStatus | null>(null);
  const [counts, setCounts] = useState<MyListingCounts | null>(null);
  const [state, setState] = useState<State>(INITIAL);
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  const loadCounts = useCallback(async () => {
    const result = await api.request<MyListingCounts>('/v1/me/listings/counts');
    if (result.ok) setCounts(result.data);
  }, [api]);

  const load = useCallback(
    async (mode: 'loading' | 'refreshing' | 'loadingMore') => {
      const cursor = mode === 'loadingMore' ? stateRef.current.nextCursor : null;
      if (mode === 'loadingMore' && !cursor) return;
      setState((prev) => ({ ...prev, status: mode, error: null }));
      const query = new URLSearchParams();
      if (tab) query.set('status', tab);
      if (cursor) query.set('cursor', cursor);
      const qs = query.toString();
      const [result] = await Promise.all([
        api.request<Page<MyListing>>(`/v1/me/listings${qs ? `?${qs}` : ''}`),
        mode === 'loadingMore' ? null : loadCounts(),
      ]);
      if (!result.ok) {
        setState((prev) => ({ ...prev, status: 'error', error: result.error.message }));
        return;
      }
      setState((prev) => ({
        items: mode === 'loadingMore' ? [...prev.items, ...result.data.items] : result.data.items,
        nextCursor: result.data.nextCursor,
        status: 'ready',
        error: null,
      }));
    },
    [api, loadCounts, tab],
  );

  useEffect(() => {
    void load('loading');
  }, [load]);

  // Formdan veya siteden dönünce liste yenilenir (taslak yayınlanmış olabilir).
  const focusedBefore = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (focusedBefore.current) void load('refreshing');
      focusedBefore.current = true;
    }, [load]),
  );

  const run = async (item: MyListing, action: ListingAction) => {
    const request = actionRequest(item.id, action);
    if (!request) return;
    setBusy(`${item.id}:${action}`);
    setFeedback(null);
    const result = await api.request(request.path, { method: request.method });
    setBusy(null);
    if (!result.ok) {
      setFeedback({ tone: 'error', text: result.error.message });
      return;
    }
    setFeedback({ tone: 'success', text: t(`myListings.done.${action}`) });
    await load('refreshing');
  };

  const act = (item: MyListing, action: ListingAction) => {
    switch (actionTarget(action, item.status)) {
      case 'sell':
        router.push({ pathname: '/sell', params: { draft: item.id } });
        return;
      case 'site':
        void openBrowserAsync(
          localizedUrl(env.siteUrls[currentMarket], locale, 'editListing', undefined, {
            id: item.id,
          }),
        );
        return;
      case 'confirmDelete':
        Alert.alert(t('myListings.actions.delete'), t('myListings.confirmDelete'), [
          { text: t('myListings.cancel'), style: 'cancel' },
          {
            text: t('myListings.actions.delete'),
            style: 'destructive',
            onPress: () => void run(item, action),
          },
        ]);
        return;
      case 'request':
        void run(item, action);
    }
  };

  const now = new Date();
  const total = totalCount(counts);

  return (
    <FlatList
      testID="my-listings-screen"
      data={state.items}
      keyExtractor={(item) => item.id}
      contentContainerStyle={styles.content}
      style={{ backgroundColor: palette.background }}
      onEndReached={() => {
        if (state.status === 'ready') void load('loadingMore');
      }}
      onEndReachedThreshold={0.5}
      refreshControl={
        <RefreshControl
          refreshing={state.status === 'refreshing'}
          onRefresh={() => void load('refreshing')}
          tintColor={palette.primary}
        />
      }
      ListHeaderComponent={
        <View style={styles.header}>
          <StandingBanner />
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.tabs} accessibilityLabel={t('myListings.tabs')}>
              {statusTabs(counts).map((status) => (
                <Chip
                  key={status ?? 'all'}
                  label={t('myListings.tab', {
                    label: status ? t(`listing:status.${status}`) : t('myListings.all'),
                    count: status ? (counts?.[status] ?? 0) : total,
                  })}
                  active={status === tab}
                  onPress={() => setTab(status)}
                  testID={`my-listings-tab-${status ?? 'all'}`}
                />
              ))}
            </View>
          </ScrollView>
          {feedback ? (
            <Notice tone={feedback.tone} testID="my-listings-feedback">
              {feedback.text}
            </Notice>
          ) : null}
          {state.status === 'error' ? (
            <Notice tone="error" testID="my-listings-error">
              {state.error}
            </Notice>
          ) : null}
          {state.status === 'loading' ? <Loading /> : null}
        </View>
      }
      ListEmptyComponent={
        state.status === 'ready' ? (
          <Body muted testID="my-listings-empty">
            {t('myListings.empty')}
          </Body>
        ) : undefined
      }
      ListFooterComponent={state.status === 'loadingMore' ? <Loading /> : undefined}
      renderItem={({ item }) => {
        const price = priceText(item.price, locale);
        const actions = myListingActions(item, currentMarket, me?.status, now);
        return (
          <Card>
            <View style={styles.row} testID={`my-listing-${item.id}`}>
              {item.cover ? (
                <Image source={{ uri: item.cover }} style={styles.cover} contentFit="cover" />
              ) : (
                <View style={[styles.cover, { backgroundColor: palette.muted }]} />
              )}
              <View style={styles.info}>
                <Text
                  style={[TYPE.small, { color: palette.mutedForeground }]}
                  testID={`my-listing-status-${item.id}`}
                >
                  {`${t(`listing:status.${item.status}`)} · ${item.category.name}`}
                </Text>
                <Text
                  style={[TYPE.label, { color: palette.foreground }]}
                  numberOfLines={2}
                  onPress={
                    item.status === 'ACTIVE' || item.status === 'SOLD'
                      ? () => router.push({ pathname: '/listing/[id]', params: { id: item.id } })
                      : undefined
                  }
                  testID={`my-listing-title-${item.id}`}
                >
                  {item.title}
                </Text>
                {price ? (
                  <Text style={[TYPE.label, { color: palette.accent }]}>{price}</Text>
                ) : null}
                <Text style={[TYPE.small, { color: palette.mutedForeground }]}>
                  {item.expiresAt
                    ? t('myListings.expires', {
                        date: dateText(item.expiresAt, locale, currentMarket),
                      })
                    : t('myListings.updated', {
                        date: dateText(item.updatedAt, locale, currentMarket),
                      })}
                </Text>
              </View>
            </View>
            {item.status === 'REJECTED' && item.rejectCode ? (
              <Text
                style={[TYPE.small, { color: palette.danger }]}
                testID={`my-listing-reject-${item.id}`}
              >
                {t('myListings.rejected', {
                  reason: t(`listing:rejectReasons.${item.rejectCode}`),
                })}
                {item.rejectReason ? ` ${item.rejectReason}` : null}
              </Text>
            ) : null}
            {actions.length > 0 ? (
              <View style={styles.actions}>
                {actions.map((action) => (
                  <View key={action} style={styles.action}>
                    <Button
                      label={t(`myListings.actions.${action}`)}
                      variant={
                        action === 'delete'
                          ? 'danger'
                          : action === 'publish' || action === 'renew'
                            ? 'primary'
                            : 'secondary'
                      }
                      busy={busy === `${item.id}:${action}`}
                      disabled={busy !== null}
                      onPress={() => act(item, action)}
                      testID={`my-listing-${action}-${item.id}`}
                    />
                  </View>
                ))}
              </View>
            ) : null}
          </Card>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: SPACE.md, gap: SPACE.md },
  header: { gap: SPACE.sm },
  tabs: { flexDirection: 'row', gap: SPACE.xs },
  row: { flexDirection: 'row', gap: SPACE.md },
  cover: { width: 88, height: 88, borderRadius: RADIUS.md },
  info: { flex: 1, gap: SPACE.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm },
  action: { minWidth: '45%', flexGrow: 1 },
});
