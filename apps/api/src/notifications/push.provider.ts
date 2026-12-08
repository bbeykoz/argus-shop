export type PushPlatformName = 'IOS' | 'ANDROID' | 'WEB';

export interface PushTarget {
  readonly platform: PushPlatformName;
  readonly token: string;
}

export interface PushMessage {
  readonly title: string;
  readonly body: string;
  readonly url: string;
}

/** `invalidToken`: cihaz kaydı geçersiz (uygulama silinmiş); kayıt silinir. */
export type PushResult = 'sent' | 'invalidToken';

/**
 * Push gönderim adaptörü. Gerçek sağlayıcı (FCM ve APNs) Faz 9'da mobil uygulamayla bağlanacak;
 * yeni sağlayıcı bu sınıfı genişletir ve `PUSH_PROVIDER` ile seçilir.
 */
export abstract class PushProvider {
  abstract send(target: PushTarget, message: PushMessage): Promise<PushResult>;
}
