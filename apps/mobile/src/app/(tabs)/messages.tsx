import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { ConversationRow } from '../../components/messaging/conversation-row';
import { Body, Button, Loading, Notice, Screen, Title } from '../../components/ui';
import { deviceTimeZone } from '../../lib/messaging';
import { usePreferences } from '../../lib/preferences';
import { useSession } from '../../lib/session';
import { useInbox } from '../../lib/use-inbox';
import { SPACE, usePalette } from '../../theme';

/**
 * Mesajlar sekmesi (ADR-0073): son iletiye göre sıralı sohbetler; yeni ileti gelince ve sekmeye
 * dönünce tazelenir. Sohbet ilanın marketinde tutulur; başka marketin ilanı etiketlenir.
 */
export default function MessagesTab() {
  const { t } = useTranslation();
  const palette = usePalette();
  const { status } = useSession();
  const { market, suggestedMarket, locale } = usePreferences();
  const signedIn = status === 'signedIn';
  const inbox = useInbox(signedIn);
  const timeZone = useMemo(deviceTimeZone, []);
  const { reload } = inbox;

  // Sohbetten dönünce okunmamış sayıları güncel olsun (ilk odakta zaten yükleniyor).
  const focusedBefore = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (focusedBefore.current && signedIn) reload();
      focusedBefore.current = true;
    }, [signedIn, reload]),
  );

  if (!signedIn) {
    return (
      <Screen testID="tab-screen-messages">
        <Title>{t('messages.title')}</Title>
        <Notice tone="info">{t('messages.signIn')}</Notice>
        <Button
          label={t('account.login')}
          onPress={() => router.push('/login')}
          testID="messages-login"
        />
      </Screen>
    );
  }

  if (inbox.status === 'loading') return <Loading />;

  return (
    <View
      style={[styles.flex, { backgroundColor: palette.background }]}
      testID="tab-screen-messages"
    >
      <FlatList
        data={inbox.items}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <ConversationRow
            item={item}
            market={market ?? suggestedMarket}
            locale={locale}
            timeZone={timeZone}
            onPress={() => router.push({ pathname: '/conversation/[id]', params: { id: item.id } })}
          />
        )}
        refreshControl={<RefreshControl refreshing={inbox.refreshing} onRefresh={inbox.refresh} />}
        onEndReached={inbox.loadMore}
        onEndReachedThreshold={0.5}
        ListHeaderComponent={
          inbox.message ? (
            <View style={styles.pad}>
              <Notice tone="error" testID="inbox-error">
                {inbox.message}
              </Notice>
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          inbox.status === 'ready' ? (
            <View style={styles.pad} testID="inbox-empty">
              <Title>{t('messages.empty')}</Title>
              <Body muted>{t('messages.emptyHint')}</Body>
            </View>
          ) : undefined
        }
        ListFooterComponent={inbox.loadingMore ? <Loading /> : undefined}
        testID="inbox-list"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pad: { padding: SPACE.lg, gap: SPACE.md },
});
