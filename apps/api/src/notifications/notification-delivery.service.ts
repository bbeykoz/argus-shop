import { getMarketConfig } from '@argus/config';
import { decodeId, type Market } from '@argus/types';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ENV, perMarket, type Env } from '../config/env.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { RedisService } from '../infra/redis.service.js';
import { MailService } from '../mail/mail.service.js';
import { SmsProvider } from '../sms/sms.provider.js';
import { isNotificationType } from './channels.js';
import {
  conversationIdOf,
  renderNotificationEmail,
  renderPush,
  renderSms,
  targetOf,
  targetUrl,
} from './notification-render.js';
import { PushProvider } from './push.provider.js';

/**
 * Bildirim alabilen hesap durumları. Askıya alınan ve kapatılan hesap da sipariş ve yaptırım
 * bildirimlerini alır (ADR-0048).
 */
export const NOTIFIABLE_STATUSES: readonly string[] = [
  'ACTIVE',
  'RESTRICTED',
  'SUSPENDED',
  'BANNED',
];
/** Tarama, gecikmiş bekleyen gönderimleri bu kadar süre sonra yeniden kuyruğa koyar. */
export const SWEEP_GRACE_MS = 2 * 60_000;
export const SWEEP_BATCH = 500;
/** Gönderim sonucu ve atlama nedeni (kişisel veri içermez). */
export type DeliveryOutcome = 'sent' | 'skipped' | 'noop';

const REASON_MAX = 200;

/**
 * Kanal başına gönderim (outbox, ADR-0028). İş tekrar çalışırsa yalnızca `PENDING` kayıt
 * işlenir; gönderilmiş bildirim ikinci kez gitmez. Hata yeniden denemeye bırakılır.
 */
@Injectable()
export class NotificationDeliveryService {
  private readonly logger = new Logger(NotificationDeliveryService.name);

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly databases: DatabaseRouter,
    private readonly pii: PiiCrypto,
    private readonly mail: MailService,
    private readonly sms: SmsProvider,
    private readonly push: PushProvider,
    private readonly redis: RedisService,
  ) {}

  async deliver(market: Market, id: string, now = new Date()): Promise<DeliveryOutcome> {
    const db = this.databases.db(market);
    const delivery = await db.notificationDelivery.findUnique({ where: { id } });
    if (!delivery || delivery.status !== 'PENDING') return 'noop';
    const skip = async (reason: string): Promise<DeliveryOutcome> => {
      await db.notificationDelivery.update({
        where: { id },
        data: { status: 'SKIPPED', reason, sentAt: null },
      });
      return 'skipped';
    };

    const notification = await db.notification.findUnique({
      where: { id: delivery.notificationId },
    });
    if (!notification || !isNotificationType(notification.type)) return skip('unknownType');
    const type = notification.type;
    const user = await db.user.findUnique({
      where: { id: delivery.userId },
      select: { status: true, locale: true, emailEnc: true, phoneEnc: true },
    });
    if (!user || !NOTIFIABLE_STATUSES.includes(user.status)) return skip('inactive');
    if (await this.seen(market, delivery.userId, type, notification)) return skip('read');

    const locale = user.locale;
    const target = targetOf(type, notification.data);
    const url = targetUrl(perMarket(this.env, 'APP_BASE_URL', market), locale, target);
    try {
      switch (delivery.channel) {
        case 'EMAIL': {
          const profile = await db.profile.findUnique({
            where: { userId: delivery.userId },
            select: { displayName: true },
          });
          const email = renderNotificationEmail(
            locale,
            type,
            notification.data,
            profile?.displayName ?? '',
            url,
          );
          if (!email) return skip('noTemplate');
          await this.mail.send({ to: this.pii.decrypt(market, user.emailEnc), ...email });
          break;
        }
        case 'SMS': {
          const text = renderSms(locale, type, notification.data, url);
          if (!text || !user.phoneEnc) return skip('noPhone');
          if (!(await this.withinSmsLimit(market, delivery.userId, now))) return skip('smsLimit');
          await this.sms.send(this.pii.decrypt(market, user.phoneEnc), text);
          break;
        }
        case 'PUSH': {
          const devices = await db.pushDevice.findMany({ where: { userId: delivery.userId } });
          if (devices.length === 0) return skip('noDevice');
          const message = { ...renderPush(locale, type, notification.data), url, target };
          let delivered = 0;
          for (const device of devices) {
            const result = await this.push.send(
              { platform: device.platform, token: this.pii.decrypt(market, device.tokenEnc) },
              message,
            );
            if (result === 'sent') delivered += 1;
            if (result === 'invalidToken') {
              await db.pushDevice.deleteMany({ where: { id: device.id } });
            }
          }
          // Hiçbir cihaza gitmediyse (hepsi geçersiz veya desteklenmeyen) gönderilmiş sayılmaz.
          if (delivered === 0) return skip('noDevice');
          break;
        }
        default:
          return skip('channel');
      }
    } catch (error) {
      await db.notificationDelivery.update({
        where: { id },
        data: { attempts: { increment: 1 }, reason: String(error).slice(0, REASON_MAX) },
      });
      throw error;
    }
    await db.notificationDelivery.update({
      where: { id },
      data: { status: 'SENT', sentAt: now, attempts: { increment: 1 }, reason: null },
    });
    return 'sent';
  }

  /** Yeniden denemeler tükendi: kayıt kalıcı başarısız. */
  async markFailed(market: Market, id: string, reason: string): Promise<void> {
    await this.databases.db(market).notificationDelivery.updateMany({
      where: { id, status: 'PENDING' },
      data: { status: 'FAILED', reason: reason.slice(0, REASON_MAX) },
    });
  }

  /** Vakti geçmiş ama işlenmemiş gönderimler (kuyruğa yazılamamış veya kaybolmuş iş). */
  async overdue(market: Market, now = new Date()): Promise<{ id: string; dueAt: Date }[]> {
    return this.databases.db(market).notificationDelivery.findMany({
      where: { status: 'PENDING', dueAt: { lt: new Date(now.getTime() - SWEEP_GRACE_MS) } },
      orderBy: { dueAt: 'asc' },
      take: SWEEP_BATCH,
      select: { id: true, dueAt: true },
    });
  }

  /** Saklama süresi dolan bildirimler (gönderim kayıtları birlikte silinir). */
  async cleanup(market: Market, now = new Date()): Promise<number> {
    const days = getMarketConfig(market).notifications.retentionDays;
    const { count } = await this.databases.db(market).notification.deleteMany({
      where: { createdAt: { lt: new Date(now.getTime() - days * 86_400_000) } },
    });
    if (count > 0) this.logger.log(`Eski bildirimler silindi (${market}): ${count}`);
    return count;
  }

  /**
   * Sohbet bildirimi: alıcı sohbeti bildirimden sonra okuduysa e-posta, SMS ve push gitmez
   * (okunmamış mesaj e-postası bu denetimle "15 dakika okunmazsa" olur).
   */
  private async seen(
    market: Market,
    userId: string,
    type: Parameters<typeof conversationIdOf>[0],
    notification: { data: unknown; createdAt: Date },
  ): Promise<boolean> {
    const decoded = decodeId(conversationIdOf(type, notification.data) ?? '');
    if (!decoded) return false;
    const conversation = await this.databases.db(decoded.market).conversation.findUnique({
      where: { id: decoded.uuid },
      select: {
        sellerId: true,
        buyerMarket: true,
        buyerId: true,
        sellerLastReadAt: true,
        buyerLastReadAt: true,
      },
    });
    if (!conversation) return true;
    const isSeller = decoded.market === market && conversation.sellerId === userId;
    const isBuyer = conversation.buyerMarket === market && conversation.buyerId === userId;
    const lastRead = isSeller
      ? conversation.sellerLastReadAt
      : isBuyer
        ? conversation.buyerLastReadAt
        : null;
    return lastRead !== null && lastRead >= notification.createdAt;
  }

  /** Günlük SMS sınırı (market günü, Redis sayacı). Redis yoksa gönderilmez. */
  private async withinSmsLimit(market: Market, userId: string, now: Date): Promise<boolean> {
    const config = getMarketConfig(market);
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: config.timeZone }).format(now);
    const key = `notif:sms:${market}:${userId}:${day}`;
    const redis = await this.redis.ready();
    const count = await redis.incr(key);
    if (count === 1) await redis.expire(key, 2 * 86_400);
    return count <= config.notifications.smsDailyLimit;
  }
}
