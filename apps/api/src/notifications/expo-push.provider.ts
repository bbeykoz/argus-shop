import { Logger } from '@nestjs/common';
import {
  PushProvider,
  type PushMessage,
  type PushResult,
  type PushTarget,
} from './push.provider.js';

export const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const TIMEOUT_MS = 10_000;
/** Expo push tokenı: `ExponentPushToken[…]` (eski) veya `ExpoPushToken[…]`. */
const EXPO_TOKEN = /^Expo(?:nent)?PushToken\[[A-Za-z0-9_-]{8,}\]$/;

interface ExpoTicket {
  readonly status?: 'ok' | 'error';
  readonly message?: string;
  readonly details?: { readonly error?: string };
}

/**
 * Expo Push Service (ADR-0072). Uygulama `expo-notifications` ile aldığı Expo tokenını kaydeder;
 * Expo, FCM ve APNs'e iletir (FCM ve APNs anahtarları Expo hesabındadır). Erişim tokenı
 * (`EXPO_ACCESS_TOKEN`) Expo'da "gelişmiş push güvenliği" açıksa zorunludur.
 *
 * Bildirim metninde ileti içeriği yoktur (yalnızca tür, gönderen adı ve ilan başlığı). Token ve
 * metin loga yazılmaz. Teslim makbuzları (`getReceipts`) henüz sorgulanmaz.
 */
export class ExpoPushProvider extends PushProvider {
  private readonly logger = new Logger(ExpoPushProvider.name);

  constructor(
    private readonly accessToken: string,
    private readonly fetcher: typeof fetch = fetch,
    private readonly url: string = EXPO_PUSH_URL,
  ) {
    super();
  }

  async send(target: PushTarget, message: PushMessage): Promise<PushResult> {
    if (target.platform === 'WEB') return 'unsupported';
    if (!EXPO_TOKEN.test(target.token)) return 'invalidToken';
    const response = await this.fetcher(this.url, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        ...(this.accessToken ? { authorization: `Bearer ${this.accessToken}` } : {}),
      },
      body: JSON.stringify([
        {
          to: target.token,
          title: message.title,
          body: message.body,
          data: {
            url: message.url,
            page: message.target.page,
            params: message.target.params ?? {},
          },
          sound: 'default',
          priority: 'high',
        },
      ]),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Expo push yanıtı ${response.status}`);
    const payload = (await response.json()) as { data?: readonly ExpoTicket[] };
    const ticket = payload.data?.[0];
    if (ticket?.status === 'ok') return 'sent';
    const code = ticket?.details?.error ?? 'unknown';
    if (code === 'DeviceNotRegistered') return 'invalidToken';
    this.logger.warn(`Expo push reddedildi (${target.platform}): ${code}`);
    throw new Error(`Expo push hatası: ${code}`);
  }
}
