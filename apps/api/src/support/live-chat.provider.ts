import { createHmac } from 'node:crypto';
import type { Locale } from '@argus/types';

/** Pencereye verilen kullanıcı: herkese açık kimlik, görünen ad ve dil (e-posta gönderilmez). */
export interface LiveChatIdentity {
  readonly userId: string;
  readonly name: string | null;
  readonly locale: Locale;
}

/** Web'in yükleyeceği pencere ayarı ve kimlik imzası. */
export interface LiveChatWidget {
  readonly provider: string;
  /** Aracın site/çalışma alanı kimliği (geliştirme taklidinde `dev`). */
  readonly siteId: string;
  /** Yüklenecek betik; taklitte yok (web kendi panelini gösterir). */
  readonly scriptUrl: string | null;
  readonly user: LiveChatIdentity & {
    /** HMAC-SHA256(anahtar, userId): araç kimliği bununla doğrular, başkası adına sohbet açılmaz. */
    readonly hash: string;
  };
}

/**
 * Canlı destek aracı uyarlaması (Faz 8j, ADR-0062). Gerçek araç (Crisp, Intercom vb.) bu sınıfı
 * genişletir ve `LIVE_CHAT_PROVIDER` ile seçilir. Pencere yalnızca kullanıcı tıklayınca yüklenir.
 */
export abstract class LiveChatProvider {
  /** Kapalıysa null. */
  abstract widget(identity: LiveChatIdentity): LiveChatWidget | null;
}

export const identityHash = (secret: string, userId: string) =>
  createHmac('sha256', secret).update(userId).digest('hex');

/** Canlı destek kapalı (`LIVE_CHAT_PROVIDER=none`). */
export class NoLiveChatProvider extends LiveChatProvider {
  widget(): null {
    return null;
  }
}

/** Geliştirmede imzalanan sabit anahtar; gerçek araçta panelden alınan anahtar zorunludur. */
const DEV_SECRET = 'argus-local-dev-only-live-chat-identity';

/**
 * Geliştirme taklidi: dış betik yüklenmez, web "canlı destek (geliştirme)" panelini gösterir.
 * Üretim modunda yalnızca `ALLOW_DEV_PROVIDERS=true` ile açılır.
 */
export class DevLiveChatProvider extends LiveChatProvider {
  constructor(private readonly secret: string = DEV_SECRET) {
    super();
  }

  widget(identity: LiveChatIdentity): LiveChatWidget {
    return {
      provider: 'dev',
      siteId: 'dev',
      scriptUrl: null,
      user: { ...identity, hash: identityHash(this.secret, identity.userId) },
    };
  }
}
