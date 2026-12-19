import { formatDateTime } from '@argus/i18n';
import type { NotificationView } from '@argus/types';
import { router, Stack } from 'expo-router';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { Body, Button, Loading, Notice, Title } from '../components/ui';
import { deviceTimeZone } from '../lib/messaging';
import { usePreferences } from '../lib/preferences';
import { notificationText, useNotifications } from '../lib/use-notifications';
import { useOpenTarget } from '../lib/use-open-target';
import { MIN_TOUCH, SPACE, TYPE, usePalette } from '../theme';

/**
 * Bildirimler (ADR-0074): web'deki zil listesiyle aynı içerik. Dokununca bildirim okunur ve hedefi
 * açılır (uygulamada ekranı yoksa sitede). Yeni bildirim canlı eklenir.
 */
export default function NotificationsScreen() {
  const { t } = useTranslation();
  const palette = usePalette();
  const { locale } = usePreferences();
  const list = useNotifications();
  const open = useOpenTarget();
  const timeZone = useMemo(deviceTimeZone, []);
  const hasUnread = list.items.some((item) => !item.readAt);

  const press = (item: NotificationView) => {
    list.markRead(item);
    open(item.target);
  };

  if (list.status === 'loading') return <Loading />;

  return (
    <View
      style={[styles.flex, { backgroundColor: palette.background }]}
      testID="notifications-screen"
    >
      <Stack.Screen options={{ title: t('notifications:page.title') }} />
      <FlatList
        data={list.items}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => {
          const { title, body } = notificationText(t, item, locale);
          const unread = !item.readAt;
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={unread ? `${title}, ${t('notifications:page.unread')}` : title}
              onPress={() => press(item)}
              style={({ pressed }) => [
                styles.row,
                {
                  backgroundColor: pressed ? palette.muted : palette.card,
                  borderColor: palette.border,
                },
              ]}
              testID={`notification-${item.id}`}
            >
              <View
                style={[styles.dot, { backgroundColor: unread ? palette.primary : 'transparent' }]}
                testID={unread ? `notification-unread-${item.id}` : undefined}
              />
              <View style={styles.flex}>
                <Text
                  style={[
                    TYPE.body,
                    { color: palette.foreground, fontWeight: unread ? '600' : '400' },
                  ]}
                >
                  {title}
                </Text>
                <Text style={[TYPE.small, { color: palette.mutedForeground }]}>{body}</Text>
                <Text style={[TYPE.small, { color: palette.mutedForeground }]}>
                  {formatDateTime(new Date(item.createdAt), locale, timeZone)}
                </Text>
              </View>
            </Pressable>
          );
        }}
        refreshControl={<RefreshControl refreshing={list.refreshing} onRefresh={list.refresh} />}
        onEndReached={list.loadMore}
        onEndReachedThreshold={0.5}
        ListHeaderComponent={
          <View style={styles.header}>
            {list.message ? (
              <Notice tone="error" testID="notifications-error">
                {list.message}
              </Notice>
            ) : null}
            <View style={styles.actions}>
              <Button
                label={t('notifications:page.settings')}
                variant="link"
                onPress={() => router.push('/notification-settings')}
                testID="notifications-settings"
              />
              {hasUnread ? (
                <Button
                  label={t('notifications:page.markAllRead')}
                  variant="link"
                  onPress={() => void list.markAllRead()}
                  testID="notifications-read-all"
                />
              ) : null}
            </View>
          </View>
        }
        ListEmptyComponent={
          list.status === 'ready' ? (
            <View style={styles.pad} testID="notifications-empty">
              <Title>{t('notifications:page.empty')}</Title>
              <Body muted>{t('push.emptyHint')}</Body>
            </View>
          ) : undefined
        }
        ListFooterComponent={list.loadingMore ? <Loading /> : undefined}
        testID="notifications-list"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pad: { padding: SPACE.lg, gap: SPACE.md },
  header: { paddingHorizontal: SPACE.lg, paddingTop: SPACE.md, gap: SPACE.sm },
  actions: { flexDirection: 'row', justifyContent: 'space-between' },
  row: {
    flexDirection: 'row',
    gap: SPACE.md,
    minHeight: MIN_TOUCH,
    paddingHorizontal: SPACE.lg,
    paddingVertical: SPACE.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 8 },
});
