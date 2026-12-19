import type { NotificationTarget } from '@argus/types';

export type PushPlatformName = 'IOS' | 'ANDROID' | 'WEB';

export interface PushTarget {
  readonly platform: PushPlatformName;
  readonly token: string;
}

export interface PushMessage {
  readonly title: string;
  readonly body: string;
  /** Web adresi (tarayıcı ve uygulamada açılamayan sayfa için). */
  readonly url: string;
  /** Uygulama içi hedef: yerelleştirilmiş sayfa adı ve parametreleri (ADR-0072). */
  readonly target: NotificationTarget;
}

/**
 * `invalidToken`: cihaz kaydı geçersiz (uygulama silinmiş); kayıt silinir.
 * `unsupported`: sağlayıcı bu platforma göndermiyor (ör. Expo'da Web Push); kayıt kalır.
 */
export type PushResult = 'sent' | 'invalidToken' | 'unsupported';

/**
 * Push gönderim adaptörü (`PUSH_PROVIDER`). `expo`: Expo Push Service (FCM ve APNs tek uçtan,
 * ADR-0072); `dev`: yalnızca loglanır. Geçici hatada (ağ, hız sınırı) hata fırlatılır; bildirim
 * kuyruğu yeniden dener.
 */
export abstract class PushProvider {
  abstract send(target: PushTarget, message: PushMessage): Promise<PushResult>;
}
