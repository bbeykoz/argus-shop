import type { NotificationCategory, NotificationChannel } from '@argus/config';
import { Stack } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { Body, Button, Card, Heading, Loading, Notice, Screen, Toggle } from '../components/ui';
import { usePush, type PushPermission } from '../lib/push';
import { useSession } from '../lib/session';
import { SPACE } from '../theme';

interface PreferenceMatrix {
  readonly categories: readonly {
    readonly category: NotificationCategory;
    readonly channels: readonly {
      readonly channel: NotificationChannel;
      readonly enabled: boolean;
      readonly locked: boolean;
    }[];
  }[];
  readonly quietHours: { readonly start: string; readonly end: string };
  readonly smsDailyLimit: number;
  readonly emailVerified: boolean;
  readonly phoneVerified: boolean;
  readonly pushDevices: number;
}

type Load =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly message: string }
  | { readonly status: 'ready'; readonly matrix: PreferenceMatrix };

/**
 * Bildirim ayarları (ADR-0074): bu cihazın push izni ve kategori × kanal tercihleri (web'deki
 * tabloyla aynı API). Kilitli kanal ve doğrulanmamış e-posta/telefon kanalı değiştirilemez.
 */
export default function NotificationSettingsScreen() {
  const { t } = useTranslation();
  const { api } = useSession();
  const push = usePush();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);

  const fetchMatrix = useCallback(async () => {
    const result = await api.request<PreferenceMatrix>('/v1/notifications/preferences');
    setLoad(
      result.ok
        ? { status: 'ready', matrix: result.data }
        : { status: 'error', message: result.error.message },
    );
  }, [api]);

  useEffect(() => {
    void fetchMatrix();
  }, [fetchMatrix]);

  if (load.status === 'loading') return <Loading />;
  if (load.status === 'error') {
    return (
      <Screen testID="notification-settings">
        <Notice tone="error" testID="notification-settings-error">
          {load.message}
        </Notice>
        <Button label={t('account.retry')} onPress={() => void fetchMatrix()} />
      </Screen>
    );
  }

  const { matrix } = load;
  const unavailable = (channel: NotificationChannel) =>
    (channel === 'email' && !matrix.emailVerified) || (channel === 'sms' && !matrix.phoneVerified);

  const toggle = async (
    category: NotificationCategory,
    channel: NotificationChannel,
    on: boolean,
  ) => {
    const key = `${category}-${channel}`;
    const apply = (enabled: boolean) =>
      setLoad((current) =>
        current.status !== 'ready'
          ? current
          : {
              ...current,
              matrix: {
                ...current.matrix,
                categories: current.matrix.categories.map((row) =>
                  row.category !== category
                    ? row
                    : {
                        ...row,
                        channels: row.channels.map((cell) =>
                          cell.channel === channel ? { ...cell, enabled } : cell,
                        ),
                      },
                ),
              },
            },
      );
    setError(null);
    setSaving(key);
    apply(on);
    const result = await api.request<null>('/v1/notifications/preferences', {
      method: 'PUT',
      body: { category, channel, enabled: on },
    });
    setSaving(null);
    if (!result.ok) {
      apply(!on);
      setError(result.error.message);
    }
  };

  return (
    <Screen testID="notification-settings">
      <Stack.Screen options={{ title: t('notifications:settings.title') }} />
      <PushCard
        permission={push.permission}
        onEnable={() => void push.enable()}
        onSettings={push.openSettings}
      />
      <Body muted>{t('notifications:settings.intro')}</Body>
      {error ? (
        <Notice tone="error" testID="notification-settings-save-error">
          {error}
        </Notice>
      ) : null}
      {!matrix.emailVerified ? (
        <Notice tone="info">{t('notifications:settings.needsEmail')}</Notice>
      ) : null}
      {!matrix.phoneVerified ? (
        <Notice tone="info">{t('notifications:settings.needsPhone')}</Notice>
      ) : null}
      {matrix.categories.map((row) => (
        <Card key={row.category}>
          <View style={styles.category}>
            <Heading>{t(`notifications:categories.${row.category}.label`)}</Heading>
            <Body muted>{t(`notifications:categories.${row.category}.hint`)}</Body>
          </View>
          {row.channels.map((cell) => (
            <Toggle
              key={cell.channel}
              label={t(`notifications:channels.${cell.channel}`)}
              value={cell.enabled}
              disabled={
                cell.locked ||
                unavailable(cell.channel) ||
                saving === `${row.category}-${cell.channel}`
              }
              onChange={(on) => void toggle(row.category, cell.channel, on)}
              testID={`pref-${row.category}-${cell.channel}`}
            />
          ))}
        </Card>
      ))}
      <Body muted>
        {t('notifications:settings.quietHours', matrix.quietHours)}{' '}
        {t('notifications:settings.smsLimit', { count: matrix.smsDailyLimit })}
      </Body>
    </Screen>
  );
}

function PushCard({
  permission,
  onEnable,
  onSettings,
}: {
  readonly permission: PushPermission;
  readonly onEnable: () => void;
  readonly onSettings: () => void;
}) {
  const { t } = useTranslation();
  switch (permission) {
    case 'granted':
      return (
        <Notice tone="success" testID="push-on">
          {t('push.on')}
        </Notice>
      );
    case 'undetermined':
      return <Button label={t('push.enable')} onPress={onEnable} testID="push-enable" />;
    case 'denied':
      return (
        <View style={styles.push}>
          <Notice tone="warning" testID="push-denied">
            {t('push.denied')}
          </Notice>
          <Button
            label={t('push.openSettings')}
            variant="secondary"
            onPress={onSettings}
            testID="push-open-settings"
          />
        </View>
      );
    default:
      return (
        <Notice tone="info" testID="push-unavailable">
          {t('push.unavailable')}
        </Notice>
      );
  }
}

const styles = StyleSheet.create({
  category: { gap: SPACE.xs, marginBottom: SPACE.sm },
  push: { gap: SPACE.sm },
});
