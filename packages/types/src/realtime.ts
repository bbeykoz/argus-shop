/**
 * Gerçek zamanlı kanal sözleşmesi (Faz 4c, ADR-0026). Tarayıcı API'ye kısa ömürlü, tek
 * kullanımlık biletle bağlanır (`POST /v1/realtime/tickets`, web'de BFF üzerinden).
 */
/** Socket.IO yolu; bilet ucu (`/v1/realtime/tickets`) bu yolun altında olmamalı. */
export const REALTIME_PATH = '/v1/realtime/socket';

/** Sunucunun gönderdiği olaylar. */
export const SERVER_EVENTS = {
  /** Yeni ileti (metin, teklif, sistem). Görünüm alıcının tarafına göredir (`fromMe`). */
  message: 'message:new',
  /** Okundu bilgisi: `by: 'them'` karşı taraf okudu; `'me'` başka sekmemde okudum. */
  read: 'conversation:read',
  /** Karşı taraf yazıyor (en çok 2 sn'de bir). */
  typing: 'typing',
  /** İzlenen sohbetlerdeki karşı tarafın çevrimiçi durumu değişti. */
  presence: 'presence',
  /** Yeni uygulama içi bildirim ve okunmamış sayısı (Faz 4e). */
  notification: 'notification:new',
  /** Bildirimler başka bir sekmede okundu; güncel okunmamış sayısı. */
  notificationRead: 'notification:read',
  /** Aracılı siparişin üçlü sohbetinde yeni ileti (Faz 6e). Görünüm okuyanın bakışıyla (`mine`). */
  orderMessage: 'order:message',
} as const;

/** İstemcinin gönderdiği olaylar. */
export const CLIENT_EVENTS = {
  /** Sohbeti izle: yazıyor ve çevrimiçi bilgisi gelir. Yanıt (ack): `WatchAck`. */
  watch: 'conversation:watch',
  unwatch: 'conversation:unwatch',
  /** Yazıyorum (yalnızca izlenen sohbette). */
  typing: 'typing',
} as const;

export interface PresenceState {
  readonly online: boolean;
  /** Son görülme; çevrimiçiyken veya bilinmiyorsa null. */
  readonly lastSeenAt: string | null;
}

export type WatchAck =
  ({ readonly ok: true } & PresenceState) | { readonly ok: false; readonly code: string };

export interface ReadEvent {
  readonly conversationId: string;
  readonly by: 'me' | 'them';
  readonly at: string;
}

export interface TypingEvent {
  readonly conversationId: string;
}

export interface PresenceEvent extends PresenceState {
  readonly userId: string;
}

/** Bildirimin bağlantısı: yerelleştirilmiş sayfa adı ve parametreleri (`LOCALIZED_PATHS`). */
export interface NotificationTarget {
  readonly page: string;
  readonly params?: Readonly<Record<string, string>>;
  /** Sayfadaki yer (ör. ilanın Soru-Cevap sekmesi); uygulama yok sayar. */
  readonly hash?: string;
}

/** Zil listesindeki bildirim. Metin istemcide `notifications.types.<type>` ile üretilir. */
export interface NotificationView {
  readonly id: string;
  readonly type: string;
  readonly category: string;
  readonly values: Readonly<Record<string, string | number>>;
  /** Teklif tutarı (istemci `formatMoney` ile `values.amount` olarak biçimler). */
  readonly amount: { readonly amountMinor: number; readonly currency: string } | null;
  readonly target: NotificationTarget;
  readonly readAt: string | null;
  readonly createdAt: string;
}

export interface NotificationEvent {
  readonly notification: NotificationView;
  readonly unread: number;
}

export interface NotificationReadEvent {
  readonly unread: number;
}
