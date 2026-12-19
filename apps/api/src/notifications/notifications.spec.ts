import { encodeId, type Market } from '@argus/types';
import { HttpStatus } from '@nestjs/common';
import { FakeRedis } from '../../test/fake-redis.js';
import { rejection } from '../../test/kyc-helpers.js';
import { memoryRouter } from '../../test/memory-db.js';
import type { AuthUser } from '../auth/auth.types.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import type { RedisService } from '../infra/redis.service.js';
import type { MailService } from '../mail/mail.service.js';
import type { RealtimePublisher } from '../realtime/realtime.publisher.js';
import type { SmsProvider } from '../sms/sms.provider.js';
import { testEnv } from '../test-env.js';
import { enabledChannels, quietUntil } from './channels.js';
import { DevPushProvider } from './dev-push.provider.js';
import { NotificationDeliveryService, SWEEP_GRACE_MS } from './notification-delivery.service.js';
import {
  notificationView,
  renderNotificationEmail,
  renderPush,
  renderSms,
} from './notification-render.js';
import { DevicesController, NotificationsController } from './notifications.controller.js';
import { NotificationsQueue } from './notifications.queue.js';
import { NotificationsService } from './notifications.service.js';
import { NotificationPreferencesService } from './preferences.service.js';

const id = (n: number) => `0193a5b2-7c1e-7f00-8a00-${n.toString(16).padStart(12, '0')}`;
const SELLER = id(1);
const BUYER = id(2);
const LISTING = id(3);
const CONVERSATION = id(4);
const NOON = new Date('2026-12-09T10:00:00Z'); // İstanbul 13:00, Sofya 12:00
const NIGHT = new Date('2026-12-09T21:30:00Z'); // İstanbul 00:30
const auth = (market: Market, userId: string): AuthUser => ({
  market,
  userId,
  publicId: encodeId(market, userId),
  sessionId: 's1',
});
const conversationId = encodeId('TR', CONVERSATION);
const offerData = {
  conversationId,
  listingTitle: 'Trek bisiklet',
  from: 'Ayşe',
  amount: { amountMinor: 900_000, currency: 'TRY' as const },
};

async function setup() {
  const { dbs, router } = memoryRouter();
  const databases = router as unknown as DatabaseRouter;
  const env = testEnv();
  const pii = new PiiCrypto(env);
  for (const [market, userId, locale] of [
    ['TR', SELLER, 'tr'],
    ['BG', BUYER, 'bg'],
  ] as const) {
    await dbs[market].user.create({
      data: {
        id: userId,
        status: 'ACTIVE',
        locale,
        emailEnc: pii.encrypt(market, `${locale}@example.com`),
        emailVerifiedAt: NOON,
        phoneEnc: pii.encrypt(market, market === 'TR' ? '+905321234567' : '+359888123456'),
        phoneVerifiedAt: NOON,
      },
    });
  }
  await dbs.TR.profile.create({ data: { userId: SELLER, displayName: 'Mehmet' } });
  await dbs.TR.conversation.create({
    data: {
      id: CONVERSATION,
      listingId: LISTING,
      sellerId: SELLER,
      buyerMarket: 'BG',
      buyerId: BUYER,
      sellerLastReadAt: null,
      buyerLastReadAt: null,
    },
  });
  const queue = { enqueue: vi.fn(async () => undefined) };
  const realtime = { toUser: vi.fn() };
  const service = new NotificationsService(
    databases,
    queue as unknown as NotificationsQueue,
    realtime as unknown as RealtimePublisher,
  );
  const mail = { send: vi.fn(async () => undefined) };
  const sms = { send: vi.fn(async () => undefined) };
  const push = new DevPushProvider();
  const redis = new FakeRedis();
  const deliveries = new NotificationDeliveryService(
    env,
    databases,
    pii,
    mail as unknown as MailService,
    sms as unknown as SmsProvider,
    push,
    { ready: async () => redis } as unknown as RedisService,
  );
  const preferences = new NotificationPreferencesService(databases, pii);
  return { dbs, service, queue, realtime, deliveries, mail, sms, push, redis, preferences, pii };
}
type Setup = Awaited<ReturnType<typeof setup>>;

const deliveriesOf = (s: Setup, market: Market = 'TR') =>
  s.dbs[market].notificationDelivery.rows as {
    id: string;
    channel: string;
    status: string;
    dueAt: Date;
    reason: string | null;
    attempts: number;
  }[];

describe('kanal seçimi ve sessiz saatler', () => {
  it('varsayılan, tercih ve kilitli kanal', () => {
    expect(enabledChannels('TR', 'offers', [])).toEqual(['inApp', 'email', 'push']);
    expect(
      enabledChannels('TR', 'offers', [
        { category: 'offers', channel: 'SMS', enabled: true },
        { category: 'offers', channel: 'EMAIL', enabled: false },
        { category: 'messages', channel: 'PUSH', enabled: false },
      ]),
    ).toEqual(['inApp', 'sms', 'push']);
    expect(
      enabledChannels('BG', 'security', [
        { category: 'security', channel: 'EMAIL', enabled: false },
      ]),
    ).toEqual(['inApp', 'email']);
  });

  it('sessiz saatte bitişe ertelenir (market saatiyle, gece yarısını aşar)', () => {
    const quiet = { start: '22:00', end: '08:00' };
    expect(quietUntil(NOON, 'Europe/Istanbul', quiet)).toBeNull();
    expect(quietUntil(NIGHT, 'Europe/Istanbul', quiet)?.toISOString()).toBe(
      '2026-12-10T05:00:00.000Z',
    );
    // Sofya 23:30 → 08:00 yerel (UTC+2).
    expect(quietUntil(NIGHT, 'Europe/Sofia', quiet)?.toISOString()).toBe(
      '2026-12-10T06:00:00.000Z',
    );
    expect(quietUntil(NIGHT, 'Europe/Istanbul', { start: '09:00', end: '17:00' })).toBeNull();
    expect(quietUntil(NIGHT, 'Europe/Istanbul', { start: '08:00', end: '08:00' })).toBeNull();
  });
});

describe('NotificationsService.notify', () => {
  it('teklif: uygulama içi + e-posta + push (cihaz varsa); SMS tercihle; zil yayını', async () => {
    const s = await setup();
    await s.preferences.registerDevice(auth('TR', SELLER), {
      platform: 'ANDROID',
      token: 'fcm-token-0123456789',
    });
    await s.preferences.set(auth('TR', SELLER), {
      category: 'offers',
      channel: 'sms',
      enabled: true,
    });
    const created = await s.service.notify(
      { market: 'TR', userId: SELLER },
      { type: 'offerReceived', data: offerData, now: NOON },
    );
    expect(created).toBeTruthy();
    expect(deliveriesOf(s).map((d) => d.channel)).toEqual(['EMAIL', 'SMS', 'PUSH']);
    expect(deliveriesOf(s).every((d) => d.dueAt.getTime() === NOON.getTime())).toBe(true);
    expect(s.queue.enqueue).toHaveBeenCalledTimes(3);
    expect(s.realtime.toUser).toHaveBeenCalledWith(
      encodeId('TR', SELLER),
      'notification:new',
      expect.objectContaining({
        unread: 1,
        notification: expect.objectContaining({
          type: 'offerReceived',
          category: 'offers',
          values: { from: 'Ayşe', listingTitle: 'Trek bisiklet' },
          amount: { amountMinor: 900_000, currency: 'TRY' },
          target: { page: 'conversation', params: { id: conversationId } },
        }),
      }),
    );
  });

  it('yeni mesaj: zile girmez; e-posta 15 dk sonra; okunana kadar sohbet başına tek e-posta', async () => {
    const s = await setup();
    const recipient = { market: 'BG' as const, userId: BUYER };
    const input = {
      type: 'messageNew' as const,
      data: { conversationId, listingTitle: 'Trek', from: 'Mehmet' },
      group: { key: `c:${conversationId}`, since: null },
      now: NOON,
    };
    await s.service.notify(recipient, input);
    const [email] = deliveriesOf(s, 'BG');
    expect(email!.channel).toBe('EMAIL');
    expect(email!.dueAt.getTime() - NOON.getTime()).toBe(15 * 60_000);
    expect(s.queue.enqueue).toHaveBeenCalledWith('BG', email!.id, 15 * 60_000);
    expect(s.realtime.toUser).not.toHaveBeenCalled();
    expect((s.dbs.BG.notification.rows[0] as { inApp: boolean }).inApp).toBe(false);

    expect(await s.service.notify(recipient, input)).toBeNull();
    // Alıcı okuduktan sonraki ileti yeniden e-posta alır.
    const read = new Date(NOON.getTime() + 60_000);
    await s.service.notify(recipient, { ...input, group: { ...input.group, since: read } });
    expect(deliveriesOf(s, 'BG')).toHaveLength(2);
  });

  it('SMS ve push sessiz saatte sabaha ertelenir; e-posta ertelenmez', async () => {
    const s = await setup();
    await s.preferences.registerDevice(auth('TR', SELLER), {
      platform: 'IOS',
      token: 'apns-token-0123456789',
    });
    await s.service.notify(
      { market: 'TR', userId: SELLER },
      { type: 'offerAccepted', data: offerData, now: NIGHT },
    );
    const byChannel = Object.fromEntries(deliveriesOf(s).map((d) => [d.channel, d.dueAt]));
    expect(byChannel.EMAIL).toEqual(NIGHT);
    expect(byChannel.PUSH?.toISOString()).toBe('2026-12-10T05:00:00.000Z');
  });

  it('doğrulanmamış e-posta ve telefon, kapalı hesap, güvenlik e-postası', async () => {
    const s = await setup();
    await s.dbs.TR.user.update({
      where: { id: SELLER },
      data: { emailVerifiedAt: null, phoneVerifiedAt: null },
    });
    await s.preferences.set(auth('TR', SELLER), {
      category: 'offers',
      channel: 'sms',
      enabled: true,
    });
    await s.service.notify(
      { market: 'TR', userId: SELLER },
      { type: 'offerRejected', data: offerData, now: NOON },
    );
    expect(deliveriesOf(s)).toHaveLength(0);
    expect(s.dbs.TR.notification.rows).toHaveLength(1);

    await s.service.notify(
      { market: 'BG', userId: BUYER },
      { type: 'newSignIn', data: { device: 'Firefox' } },
    );
    expect(deliveriesOf(s, 'BG')).toHaveLength(0);
    expect(s.dbs.BG.notification.rows).toHaveLength(1);

    await s.dbs.BG.user.update({ where: { id: BUYER }, data: { status: 'DELETED' } });
    expect(
      await s.service.notify(
        { market: 'BG', userId: BUYER },
        { type: 'passwordChanged', data: {} },
      ),
    ).toBeNull();
    expect(
      await s.service.notify(
        { market: 'BG', userId: id(99) },
        { type: 'passwordChanged', data: {} },
      ),
    ).toBeNull();
  });

  it('tüm kanallar kapalıysa kayıt yok; notifySafely hatayı yutar', async () => {
    const s = await setup();
    await s.preferences.set(auth('BG', BUYER), {
      category: 'messages',
      channel: 'email',
      enabled: false,
    });
    expect(
      await s.service.notify(
        { market: 'BG', userId: BUYER },
        { type: 'messageNew', data: { conversationId, listingTitle: 'x', from: 'y' } },
      ),
    ).toBeNull();
    expect(s.dbs.BG.notification.rows).toHaveLength(0);
    vi.spyOn(s.dbs.TR.user, 'findUnique').mockRejectedValueOnce(new Error('db down'));
    await expect(
      s.service.notifySafely(
        { market: 'TR', userId: SELLER },
        { type: 'priceDrop', data: { count: 1, items: [] } },
      ),
    ).resolves.toBeUndefined();
  });
});

describe('zil listesi', () => {
  it('sayfalama, okunmamış sayısı, tekil ve toplu okundu', async () => {
    const s = await setup();
    const me = auth('TR', SELLER);
    for (let i = 0; i < 22; i++) {
      await s.service.notify(
        { market: 'TR', userId: SELLER },
        { type: 'priceDrop', data: { count: i + 1, items: [] }, now: NOON },
      );
    }
    const first = await s.service.list(me);
    expect(first.items).toHaveLength(20);
    expect(first.items[0]!.values).toEqual({ count: 22 });
    expect(first.unread).toBe(22);
    const second = await s.service.list(me, first.nextBefore!);
    expect(second.items.map((i) => i.values.count)).toEqual([2, 1]);
    expect(second.nextBefore).toBeNull();

    await s.service.markRead(me, first.items[0]!.id);
    await s.service.markRead(me, first.items[0]!.id);
    expect(await s.service.unread(me)).toEqual({ notifications: 21 });
    expect(s.realtime.toUser).toHaveBeenLastCalledWith(
      encodeId('TR', SELLER),
      'notification:read',
      {
        unread: 21,
      },
    );
    await s.service.markAllRead(me);
    expect(await s.service.unread(me)).toEqual({ notifications: 0 });

    for (const bad of ['x', encodeId('BG', id(50)), encodeId('TR', id(50))]) {
      expect((await rejection(s.service.markRead(me, bad))).getStatus()).toBe(HttpStatus.NOT_FOUND);
    }
    // Başka kullanıcının bildirimi görünmez.
    expect((await s.service.list(auth('TR', id(77)))).items).toHaveLength(0);
  });

  it('bilinmeyen tür (eski kayıt) listede atlanır', () => {
    expect(
      notificationView('TR', {
        id: id(9),
        type: 'gone',
        data: {},
        readAt: null,
        createdAt: NOON,
      }),
    ).toBeNull();
  });
});

describe('NotificationDeliveryService', () => {
  async function pending(s: Setup, type: 'offerReceived' | 'messageNew', channel = 'EMAIL') {
    await s.service.notify({ market: 'TR', userId: SELLER }, { type, data: offerData, now: NOON });
    return deliveriesOf(s)
      .filter((d) => d.channel === channel && d.status === 'PENDING')
      .at(-1)!;
  }

  it('e-posta: kullanıcının dilinde, bağlantı sohbete; tekrar çalışınca gönderilmez', async () => {
    const s = await setup();
    const delivery = await pending(s, 'offerReceived');
    expect(await s.deliveries.deliver('TR', delivery.id, NOON)).toBe('sent');
    expect(s.mail.send).toHaveBeenCalledTimes(1);
    const mail = (
      s.mail.send.mock.calls[0] as unknown as [{ to: string; subject: string; text: string }]
    )[0];
    expect(mail.to).toBe('tr@example.com');
    expect(mail.subject).toMatch(/^Yeni teklif: ₺9\.000,00$/);
    expect(mail.text).toContain('Merhaba Mehmet');
    expect(mail.text).toContain(`http://tr.localhost:3000/tr/mesajlar/${conversationId}`);
    expect(mail.text).toContain('Güvenli Öde');
    expect(deliveriesOf(s).find((d) => d.id === delivery.id)).toMatchObject({
      status: 'SENT',
      attempts: 1,
    });
    expect(await s.deliveries.deliver('TR', delivery.id, NOON)).toBe('noop');
    expect(await s.deliveries.deliver('TR', id(404), NOON)).toBe('noop');
  });

  it('alıcı sohbeti okuduysa atlanır', async () => {
    const s = await setup();
    const delivery = await pending(s, 'messageNew');
    await s.dbs.TR.conversation.update({
      where: { id: CONVERSATION },
      data: { sellerLastReadAt: new Date(NOON.getTime() + 60_000) },
    });
    expect(await s.deliveries.deliver('TR', delivery.id)).toBe('skipped');
    expect(deliveriesOf(s)[0]).toMatchObject({ status: 'SKIPPED', reason: 'read' });
    expect(s.mail.send).not.toHaveBeenCalled();
  });

  it('SMS günlük sınırı; hesap kapandıysa atlanır', async () => {
    const s = await setup();
    await s.preferences.set(auth('TR', SELLER), {
      category: 'offers',
      channel: 'sms',
      enabled: true,
    });
    const results = [];
    for (let i = 0; i < 6; i++) {
      const delivery = await pending(s, 'offerReceived', 'SMS');
      results.push(await s.deliveries.deliver('TR', delivery.id, NOON));
    }
    expect(results).toEqual(['sent', 'sent', 'sent', 'sent', 'sent', 'skipped']);
    expect(s.sms.send).toHaveBeenCalledWith('+905321234567', expect.stringContaining('₺9.000,00'));
    expect([...s.redis.ttls.values()]).toEqual([2 * 86_400]);

    const last = await pending(s, 'offerReceived', 'EMAIL');
    await s.dbs.TR.user.update({ where: { id: SELLER }, data: { status: 'PENDING_DELETION' } });
    expect(await s.deliveries.deliver('TR', last.id, NOON)).toBe('skipped');
  });

  it('push: her cihaza; geçersiz token silinir; cihaz yoksa atlanır', async () => {
    const s = await setup();
    await s.preferences.registerDevice(auth('TR', SELLER), {
      platform: 'IOS',
      token: 'apns-token-aaaaaaaa',
    });
    await s.preferences.registerDevice(auth('TR', SELLER), {
      platform: 'ANDROID',
      token: 'fcm-token-bbbbbbbbb',
    });
    const delivery = await pending(s, 'offerReceived', 'PUSH');
    vi.spyOn(s.push, 'send').mockResolvedValueOnce('invalidToken');
    expect(await s.deliveries.deliver('TR', delivery.id, NOON)).toBe('sent');
    expect(s.dbs.TR.pushDevice.rows).toHaveLength(1);
    // Uygulama içi hedef web adresiyle birlikte gider (ADR-0072).
    expect(s.push.sent.at(-1)?.message).toMatchObject({
      target: { page: 'conversation', params: { id: expect.any(String) } },
      url: expect.stringContaining('/mesajlar/'),
    });

    // Hiçbir cihaza gitmezse (desteklenmeyen platform) atlanır, kayıt kalır.
    const unsupported = await pending(s, 'offerReceived', 'PUSH');
    vi.spyOn(s.push, 'send').mockResolvedValueOnce('unsupported');
    expect(await s.deliveries.deliver('TR', unsupported.id, NOON)).toBe('skipped');
    expect(s.dbs.TR.pushDevice.rows).toHaveLength(1);

    const next = await pending(s, 'offerReceived', 'PUSH');
    s.dbs.TR.pushDevice.rows = [];
    expect(await s.deliveries.deliver('TR', next.id, NOON)).toBe('skipped');
  });

  it('hata: deneme sayısı artar ve hata yükselir; denemeler bitince FAILED', async () => {
    const s = await setup();
    const delivery = await pending(s, 'offerReceived');
    s.mail.send.mockRejectedValueOnce(new Error('SMTP down'));
    await expect(s.deliveries.deliver('TR', delivery.id, NOON)).rejects.toThrow('SMTP down');
    expect(deliveriesOf(s)[0]).toMatchObject({
      status: 'PENDING',
      attempts: 1,
      reason: 'Error: SMTP down',
    });
    await s.deliveries.markFailed('TR', delivery.id, 'SMTP down');
    expect(deliveriesOf(s)[0]).toMatchObject({ status: 'FAILED' });
  });

  it('tarama gecikmiş bekleyenleri, temizlik eski bildirimleri bulur', async () => {
    const s = await setup();
    await pending(s, 'offerReceived');
    expect(await s.deliveries.overdue('TR', new Date(NOON.getTime() + SWEEP_GRACE_MS - 1))).toEqual(
      [],
    );
    expect(
      await s.deliveries.overdue('TR', new Date(NOON.getTime() + SWEEP_GRACE_MS + 1)),
    ).toHaveLength(1);
    expect(await s.deliveries.cleanup('TR', new Date(NOON.getTime() + 89 * 86_400_000))).toBe(0);
    expect(await s.deliveries.cleanup('TR', new Date(NOON.getTime() + 91 * 86_400_000))).toBe(1);
  });
});

describe('metinler', () => {
  it('push, SMS ve özet e-postası üç dilde', () => {
    expect(
      renderPush('bg', 'offerCountered', {
        ...offerData,
        amount: { amountMinor: 900_000, currency: 'EUR' },
      }),
    ).toEqual({
      title: 'Насрещна оферта',
      body: expect.stringMatching(
        /^Ayşe направи насрещна оферта от 9\s?000,00\s€ за „Trek bisiklet“\.$/,
      ),
    });
    expect(renderSms('en', 'messageNew', offerData, 'https://x')).toBeNull();
    expect(renderSms('en', 'offerAccepted', offerData, 'https://x')).toMatch(
      /accepted\. https:\/\/x$/,
    );
    const digest = renderNotificationEmail(
      'en',
      'priceDrop',
      { count: 1, items: [{ text: 'Bike: €2 → €1', url: 'https://x/l' }] },
      'Ann',
      'https://x/fav',
    );
    expect(digest?.text).toContain('- Bike: €2 → €1\n  https://x/l');
    expect(renderNotificationEmail('en', 'newSignIn', {}, 'Ann', 'https://x')).toBeNull();
  });
});

describe('tercihler ve cihazlar', () => {
  it('matris, doğrulama durumu, kilitli ve seçilemeyen kanal', async () => {
    const s = await setup();
    const me = auth('BG', BUYER);
    const view = await s.preferences.get(me);
    expect(view.categories.find((c) => c.category === 'security')).toEqual({
      category: 'security',
      channels: [
        { channel: 'inApp', enabled: true, locked: true },
        { channel: 'email', enabled: true, locked: true },
      ],
    });
    expect(view).toMatchObject({
      quietHours: { start: '22:00', end: '08:00' },
      smsDailyLimit: 5,
      emailVerified: true,
      phoneVerified: true,
      pushDevices: 0,
    });
    await s.preferences.set(me, { category: 'priceDrops', channel: 'email', enabled: false });
    await s.preferences.set(me, { category: 'priceDrops', channel: 'email', enabled: true });
    expect(s.dbs.BG.notificationPreference.rows).toHaveLength(1);
    expect(
      (
        await rejection(
          s.preferences.set(me, { category: 'messages', channel: 'sms', enabled: true }),
        )
      ).key,
    ).toBe('notifications.errors.channelUnavailable');
    expect(
      (
        await rejection(
          s.preferences.set(me, { category: 'security', channel: 'email', enabled: false }),
        )
      ).key,
    ).toBe('notifications.errors.channelLocked');
  });

  it('cihaz kaydı: token şifreli, aynı token başka hesaba taşınır; silme yalnızca sahibine', async () => {
    const s = await setup();
    const device = { platform: 'ANDROID' as const, token: 'fcm-token-shared-1234' };
    const first = await s.preferences.registerDevice(auth('TR', SELLER), device);
    const other = id(60);
    const second = await s.preferences.registerDevice(auth('TR', other), device);
    expect(second.id).toBe(first.id);
    const row = s.dbs.TR.pushDevice.rows[0] as { userId: string; tokenEnc: string };
    expect(row.userId).toBe(other);
    expect(row.tokenEnc).not.toContain('fcm-token');
    expect(
      (await rejection(s.preferences.removeDevice(auth('TR', SELLER), first.id))).getStatus(),
    ).toBe(HttpStatus.NOT_FOUND);
    expect(
      (await rejection(s.preferences.removeDevice(auth('TR', other), 'bozuk'))).getStatus(),
    ).toBe(HttpStatus.NOT_FOUND);
    await s.preferences.removeDevice(auth('TR', other), first.id);
    expect(s.dbs.TR.pushDevice.rows).toHaveLength(0);
  });
});

describe('NotificationsQueue', () => {
  it('işleri yönlendirir; tarama gecikenleri yeniden kuyruğa koyar; bozuk iş reddedilir', async () => {
    const deliveries = {
      deliver: vi.fn(async () => 'sent'),
      overdue: vi.fn(async () => [{ id: 'd1' }, { id: 'd2' }]),
      cleanup: vi.fn(async () => 3),
    };
    const queue = new NotificationsQueue(
      testEnv({ JOBS_WORKER_ENABLED: 'false' }),
      deliveries as unknown as NotificationDeliveryService,
    );
    const enqueue = vi.spyOn(queue, 'enqueue').mockResolvedValue(undefined);
    await queue.onApplicationBootstrap();
    expect(await queue.handle({ name: 'deliver', data: { market: 'TR', id: 'd9' } })).toBe('sent');
    expect(deliveries.deliver).toHaveBeenCalledWith('TR', 'd9');
    expect(await queue.handle({ name: 'sweep', data: { market: 'BG' } })).toBe(2);
    expect(enqueue).toHaveBeenCalledWith('BG', 'd2', 0);
    expect(await queue.handle({ name: 'cleanup', data: { market: 'TR' } })).toBe(3);
    await expect(queue.handle({ name: 'x', data: { market: 'TR' } })).rejects.toThrow('Bilinmeyen');
    await expect(queue.handle({ name: 'deliver', data: { market: 'DE' } })).rejects.toThrow(
      'Geçersiz',
    );
    await queue.onModuleDestroy();
  });
});

describe('controller', () => {
  it('uçlar servise yönlendirir', async () => {
    const me = auth('TR', SELLER);
    const notifications = {
      list: vi.fn(async () => 'list'),
      unread: vi.fn(async () => 'unread'),
      markRead: vi.fn(async () => undefined),
      markAllRead: vi.fn(async () => undefined),
    };
    const preferences = {
      get: vi.fn(async () => 'prefs'),
      set: vi.fn(async () => undefined),
      registerDevice: vi.fn(async () => ({ id: 'd' })),
      removeDevice: vi.fn(async () => undefined),
    };
    const controller = new NotificationsController(notifications as never, preferences as never);
    expect(await controller.list(me, 'tr_x')).toBe('list');
    expect(notifications.list).toHaveBeenCalledWith(me, 'tr_x');
    await controller.list(me, ['a']);
    expect(notifications.list).toHaveBeenLastCalledWith(me, undefined);
    expect(await controller.unread(me)).toBe('unread');
    await controller.read(me, 'tr_1');
    await controller.readAll(me);
    expect(await controller.getPreferences(me)).toBe('prefs');
    await controller.setPreference(me, { category: 'offers', channel: 'sms', enabled: true });
    const devices = new DevicesController(preferences as never);
    expect(await devices.register(me, { platform: 'WEB', token: 't'.repeat(20) })).toEqual({
      id: 'd',
    });
    await devices.remove(me, 'tr_d');
    expect(preferences.removeDevice).toHaveBeenCalledWith(me, 'tr_d');
  });
});
