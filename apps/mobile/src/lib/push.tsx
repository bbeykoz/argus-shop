import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Platform } from 'react-native';
import { PushPrompt } from '../components/push-prompt';
import type { ApiClient } from './api/client';
import { pushTargetOf } from './notification-target';
import { useRealtime } from './realtime';
import { useSession } from './session';
import { pushStore } from './storage';

/**
 * Push izni (ADR-0074): `unavailable` simülatör veya EAS proje kimliği olmayan derleme (push
 * tokenı alınamaz); `undetermined` henüz sorulmadı; `denied` sistem ayarından kapalı.
 */
export type PushPermission = 'granted' | 'denied' | 'undetermined' | 'unavailable';

const ANDROID_CHANNEL = 'default';

/** EAS proje kimliği (9j'de `EAS_PROJECT_ID` ile `app.config.ts`'e girer). */
export function pushProjectId(): string | null {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: unknown } } | undefined;
  const id = extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  return typeof id === 'string' && id !== '' ? id : null;
}

export async function pushPermission(): Promise<PushPermission> {
  if (!Device.isDevice || !pushProjectId()) return 'unavailable';
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return 'granted';
  return current.canAskAgain ? 'undetermined' : 'denied';
}

/**
 * Expo push tokenını alır ve API'ye kaydeder (`POST /v1/devices`; aynı token tekrar kaydedilince
 * güncellenir). Kimlik çıkışta silmek için saklanır. İzin yoksa veya alınamazsa false.
 */
export async function registerPushDevice(api: ApiClient, channelName: string): Promise<boolean> {
  const projectId = pushProjectId();
  if (!projectId) return false;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL, {
      name: channelName,
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  let token: string;
  try {
    token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  } catch {
    return false;
  }
  const result = await api.request<{ id: string }>('/v1/devices', {
    method: 'POST',
    body: { platform: Platform.OS === 'ios' ? 'IOS' : 'ANDROID', token },
  });
  if (!result.ok) return false;
  await pushStore.saveDeviceId(result.data.id);
  return true;
}

/** Çıkışta cihaz kaydı silinir: hesap kapanınca bu cihaza push gitmez. */
export async function unregisterPushDevice(api: ApiClient): Promise<void> {
  const id = await pushStore.deviceId();
  if (!id) return;
  await api.request<null>(`/v1/devices/${encodeURIComponent(id)}`, { method: 'DELETE' });
  await pushStore.clearDeviceId();
}

// Açık sohbetin push'u önplanda gösterilmez (ileti zaten ekranda).
let activeConversation: string | null = null;

export function setActiveConversation(id: string | null): void {
  activeConversation = id;
}

export function foregroundBehavior(data: unknown): Notifications.NotificationBehavior {
  const target = pushTargetOf(data);
  const hidden =
    target?.page === 'conversation' &&
    activeConversation !== null &&
    target.params?.id === activeConversation;
  return {
    shouldShowBanner: !hidden,
    shouldShowList: !hidden,
    shouldPlaySound: false,
    shouldSetBadge: true,
  };
}

Notifications.setNotificationHandler({
  handleNotification: async (notification) => foregroundBehavior(notification.request.content.data),
});

export interface Push {
  readonly permission: PushPermission;
  /** İzni sorar (sistem penceresi) ve cihazı kaydeder; sonuç izni döner. */
  enable(): Promise<PushPermission>;
  /**
   * Anlamlı anda çağrılır (ilk ileti, ilk ilan): izin hiç sorulmadıysa önce kısa açıklama gösterilir.
   * Açıklama bir kez gösterilir; sonra yalnızca bildirim ayarlarından açılır.
   */
  suggest(): void;
  /** İzin reddedildiyse sistem ayarları. */
  openSettings(): void;
}

const OFF: Push = {
  permission: 'unavailable',
  enable: async () => 'unavailable',
  suggest: () => undefined,
  openSettings: () => undefined,
};

const PushContext = createContext<Push | null>(null);

export function PushProvider({ children }: { readonly children: ReactNode }) {
  const { t } = useTranslation();
  const { status, api, onLogout } = useSession();
  const { notifications } = useRealtime();
  const signedIn = status === 'signedIn';
  const [permission, setPermission] = useState<PushPermission>('unavailable');
  const [prompt, setPrompt] = useState(false);
  const channelName = useRef(t('push.channel'));
  channelName.current = t('push.channel');

  // Oturum açılınca izin okunur; izin varsa token kaydı yenilenir (token değişmiş olabilir).
  useEffect(() => {
    if (!signedIn) return;
    let stopped = false;
    void pushPermission().then(async (current) => {
      if (stopped) return;
      setPermission(current);
      if (current === 'granted') await registerPushDevice(api, channelName.current);
    });
    return () => {
      stopped = true;
    };
  }, [api, signedIn]);

  useEffect(() => onLogout(() => unregisterPushDevice(api)), [api, onLogout]);

  // Uygulama simgesindeki sayı okunmamış bildirimlerdir.
  useEffect(() => {
    if (permission !== 'granted') return;
    void Notifications.setBadgeCountAsync(signedIn ? notifications : 0).catch(() => undefined);
  }, [permission, signedIn, notifications]);

  const enable = useCallback(async (): Promise<PushPermission> => {
    let current = await pushPermission();
    if (current === 'undetermined') {
      const asked = await Notifications.requestPermissionsAsync();
      current = asked.granted ? 'granted' : asked.canAskAgain ? 'undetermined' : 'denied';
    }
    setPermission(current);
    if (current === 'granted') await registerPushDevice(api, channelName.current);
    return current;
  }, [api]);

  const suggest = useCallback(() => {
    if (permission !== 'undetermined') return;
    void pushStore.asked().then((asked) => {
      if (!asked) setPrompt(true);
    });
  }, [permission]);

  const close = useCallback(
    (allow: boolean) => {
      setPrompt(false);
      void pushStore.markAsked();
      if (allow) void enable();
    },
    [enable],
  );

  const value = useMemo<Push>(
    () => ({
      permission,
      enable,
      suggest,
      openSettings: () => void Linking.openSettings(),
    }),
    [permission, enable, suggest],
  );

  return (
    <PushContext.Provider value={value}>
      {children}
      <PushPrompt visible={prompt} onAllow={() => close(true)} onLater={() => close(false)} />
    </PushContext.Provider>
  );
}

/** Sağlayıcı yoksa (testler) push kullanılamaz sayılır. */
export function usePush(): Push {
  return useContext(PushContext) ?? OFF;
}
