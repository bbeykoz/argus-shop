import { getMarketConfig } from '@argus/config';
import { encodeId } from '@argus/types';
import { rejection } from '../../test/kyc-helpers.js';
import { memoryRouter } from '../../test/memory-db.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import type { ListingsService } from '../listings/listings.service.js';
import type { UsersService } from '../users/users.service.js';
import { BlocksService, MAX_BLOCKS } from './blocks.service.js';
import { decodeCursor, encodeCursor } from './conversation-access.js';
import {
  ConversationsService,
  INBOX_PAGE,
  MESSAGES_PAGE,
  preview,
} from './conversations.service.js';
import { MessageReportsService } from './message-reports.service.js';
import { MessagingFraudService } from './messaging-fraud.service.js';
import { PhishingBlocklist } from '../phishing/phishing-blocklist.service.js';
import { MessagingNotifier } from './messaging-notifier.service.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import type { RealtimePublisher } from '../realtime/realtime.publisher.js';
import type { StorageService } from '../storage/storage.service.js';
import { OffersService } from './offers.service.js';
import { testEnv } from '../test-env.js';
import { StandingService } from '../penalties/standing.service.js';

const id = (n: number) => `0193a5b2-7c1e-7f00-8a00-${String(n).padStart(12, '0')}`;
const SELLER = id(1);
const BUYER = id(2);
const BG_BUYER = id(3);
const LISTING = id(10);
const BG_LISTING = id(11);
const auth = (market: 'TR' | 'BG', userId: string): AuthUser => ({
  userId,
  market,
  publicId: encodeId(market, userId),
  sessionId: userId,
});
const seller = auth('TR', SELLER);
const buyer = auth('TR', BUYER);
const bgBuyer = auth('BG', BG_BUYER);

async function setup() {
  const { dbs, router } = memoryRouter();
  const databases = router as unknown as DatabaseRouter;
  for (const [market, userId] of [
    ['TR', SELLER],
    ['TR', BUYER],
    ['BG', BG_BUYER],
  ] as const) {
    await dbs[market].user.create({
      data: { id: userId, emailHash: `h:${userId}`, status: 'ACTIVE', kycLevel: 1 },
    });
  }
  await dbs.TR.listing.create({
    data: {
      id: LISTING,
      sellerId: SELLER,
      status: 'ACTIVE',
      title: 'Trek bisiklet',
      currency: 'TRY',
      priceMinor: 1_000_000n,
    },
  });
  await dbs.BG.listing.create({
    data: {
      id: BG_LISTING,
      sellerId: BG_BUYER,
      status: 'ACTIVE',
      title: 'Колело',
      currency: 'EUR',
    },
  });
  const users = {
    summaries: vi.fn(async (parties: { market: 'TR' | 'BG'; userId: string }[]) =>
      parties.map(({ market, userId }) => {
        const publicId = encodeId(market, userId);
        return userId === id(99)
          ? { id: publicId, market, displayName: '', avatarUrl: null, available: false }
          : {
              id: publicId,
              market,
              displayName: `Ad ${publicId.slice(-2)}`,
              avatarUrl: null,
              available: true,
            };
      }),
    ),
  };
  const listings = {
    cards: vi.fn(async (_m: unknown, _l: unknown, rows: { id: string; title: string }[]) =>
      rows.map((r) => ({ id: r.id, title: r.title })),
    ),
  };
  const blocks = new BlocksService(databases, users as unknown as UsersService);
  const env = testEnv();
  const realtime = { toUser: vi.fn() };
  const storage = {
    createDownload: vi.fn(async (key: string) => `https://s3.test/${key}?sig`),
  };
  const audit = new AuditService(new PiiCrypto(env));
  const standing = new StandingService(databases, audit, {
    notifySafely: vi.fn(async () => undefined),
  } as unknown as NotificationsService);
  const fraud = new MessagingFraudService(
    databases,
    audit,
    standing,
    new PhishingBlocklist(databases),
    env,
  );
  const notifications = { notifySafely: vi.fn(async () => undefined) };
  const conversations = new ConversationsService(
    databases,
    listings as unknown as ListingsService,
    blocks,
    fraud,
    realtime as unknown as RealtimePublisher,
    storage as unknown as StorageService,
    new MessagingNotifier(databases, notifications as unknown as NotificationsService),
  );
  const offers = new OffersService(
    databases,
    conversations,
    listings as unknown as ListingsService,
    blocks,
  );
  const reports = new MessageReportsService(
    databases,
    conversations,
    blocks,
    fraud,
    new AuditService(new PiiCrypto(env)),
  );
  return {
    dbs,
    users,
    blocks,
    conversations,
    offers,
    reports,
    fraud,
    standing,
    realtime,
    storage,
    databases,
    notifications,
  };
}

type Setup = Awaited<ReturnType<typeof setup>>;
const open = async (s: Setup, who = buyer, text = 'Merhaba, hâlâ satılık mı?') =>
  (await s.conversations.start(who, 'TR', { listingId: LISTING, text })).id;

describe('mesajlaşma bildirimleri (ADR-0028)', () => {
  type Call = [
    { market: string; userId: string },
    {
      type: string;
      data: { conversationId: string; listingTitle: string; from: string; amount?: object };
      group?: { key: string; since: Date | null };
    },
  ];
  const calls = (s: Setup) => s.notifications.notifySafely.mock.calls as unknown as Call[];

  it('yeni mesaj karşı tarafa (kendi marketinde), sohbet grubuyla; metin bildirime girmez', async () => {
    const s = await setup();
    await s.dbs.BG.profile.create({ data: { userId: BG_BUYER, displayName: 'Иван' } });
    const conversationId = await open(s, bgBuyer, 'Здравейте, IBAN BG80BNBG96611020345678');
    const [first] = calls(s);
    expect(first![0]).toEqual({ market: 'TR', userId: SELLER });
    expect(first![1]).toMatchObject({
      type: 'messageNew',
      data: { conversationId, listingTitle: 'Trek bisiklet', from: 'Иван' },
      group: { key: `c:${conversationId}`, since: null },
    });
    expect(JSON.stringify(first![1].data)).not.toContain('IBAN');
    await s.conversations.send(seller, conversationId, { text: 'Merhaba' });
    expect(calls(s)[1]![0]).toEqual({ market: 'BG', userId: BG_BUYER });
  });

  it('teklif, karşı teklif ve kabul tutarla bildirilir; geri çekme bildirilmez', async () => {
    const s = await setup();
    const conversationId = await open(s);
    s.notifications.notifySafely.mockClear();
    const offer = await s.offers.make(buyer, conversationId, 800_000);
    const counter = await s.offers.make(seller, conversationId, 900_000);
    await s.offers.accept(buyer, counter.id);
    const second = await s.offers.make(buyer, conversationId, 850_000);
    await s.offers.withdraw(buyer, second.id);
    expect(offer.id).toBeTruthy();
    expect(calls(s).map(([to, input]) => [to.userId, input.type])).toEqual([
      [SELLER, 'offerReceived'],
      [BUYER, 'offerCountered'],
      [SELLER, 'offerAccepted'],
      [SELLER, 'offerReceived'],
    ]);
    expect(calls(s)[1]![1].data.amount).toEqual({ amountMinor: 900_000, currency: 'TRY' });
    expect(calls(s)[1]![1].group).toBeUndefined();
  });

  it('bildirim hatası iletiyi bozmaz', async () => {
    const s = await setup();
    const broken = vi.spyOn(s.dbs.TR.listing, 'findUnique');
    const conversationId = await open(s);
    broken.mockRejectedValueOnce(new Error('db down'));
    await expect(
      s.conversations.send(buyer, conversationId, { text: 'Hâlâ satılık mı?' }),
    ).resolves.toBeTruthy();
  });
});

describe('gerçek zamanlı yayın (ADR-0026)', () => {
  it('yeni ileti iki tarafa kendi bakışıyla, okundu bilgisi iki tarafa duyurulur', async () => {
    const s = await setup();
    const conversationId = await open(s, bgBuyer, 'Здравейте');
    const calls = s.realtime.toUser.mock.calls as [string, string, Record<string, unknown>][];
    expect(calls.map(([to, event]) => [to, event])).toEqual([
      [encodeId('TR', SELLER), 'message:new'],
      [encodeId('BG', BG_BUYER), 'message:new'],
    ]);
    expect(calls[0]![2]).toMatchObject({ conversationId, message: { fromMe: false } });
    expect(calls[1]![2]).toMatchObject({ conversationId, message: { fromMe: true } });
    // Satıcı tarafı mağaza çalışanlarına da gider (ADR-0058), alıcı tarafı gitmez.
    expect(s.realtime.toUser.mock.calls.map((c) => c[3])).toEqual([true, false]);

    s.realtime.toUser.mockClear();
    const at = new Date('2026-12-09T10:00:00Z');
    await s.conversations.read(seller, conversationId, at);
    expect(s.realtime.toUser.mock.calls).toEqual([
      [
        encodeId('BG', BG_BUYER),
        'conversation:read',
        { conversationId, by: 'them', at: at.toISOString() },
        false,
      ],
      [
        encodeId('TR', SELLER),
        'conversation:read',
        { conversationId, by: 'me', at: at.toISOString() },
        true,
      ],
    ]);
  });

  it('teklif ve yanıtı teklif kartıyla yayınlanır', async () => {
    const s = await setup();
    const conversationId = await open(s);
    s.realtime.toUser.mockClear();
    const offer = await s.offers.make(buyer, conversationId, 900_000);
    const made = s.realtime.toUser.mock.calls as [
      string,
      string,
      { message: { kind: string; offer: { id: string } } },
    ][];
    expect(made).toHaveLength(2);
    expect(made[0]![2].message).toMatchObject({ kind: 'OFFER', offer: { id: offer.id } });
    s.realtime.toUser.mockClear();
    await s.offers.accept(seller, offer.id);
    const accepted = s.realtime.toUser.mock.calls as [
      string,
      string,
      { message: { kind: string; offer: { status: string } } },
    ][];
    expect(accepted[0]![2].message).toMatchObject({
      kind: 'SYSTEM',
      offer: { status: 'ACCEPTED' },
    });
  });
});

describe('dolandırıcılık önleme (ADR-0025)', () => {
  const IBAN = 'TR33 0006 1005 1978 6457 8413 26';

  it('IBAN içeren ileti uyarıyla saklanır ve ihlal sayılır; telefon yalnızca uyarıdır', async () => {
    const s = await setup();
    const conversationId = await open(s, buyer, `Havale yapayım mı? ${IBAN}`);
    const message = await s.conversations.send(buyer, conversationId, {
      text: 'Ara beni 0532 123 45 67',
    });
    expect(message.warnings).toEqual(['phone']);
    expect(s.dbs.TR.message.rows.map((m) => m.warnings)).toEqual([['iban'], ['phone']]);
    expect(s.dbs.TR.messagingStrike.rows).toHaveLength(1);
    expect(s.dbs.TR.messagingStrike.rows[0]).toMatchObject({
      userId: BUYER,
      conversationMarket: 'TR',
      kinds: ['iban'],
    });
    const page = await s.conversations.messages(seller, conversationId);
    expect(page.items.map((m) => m.warnings)).toEqual([['phone'], ['iban']]);
  });

  it('doğrulanmış sahte alan adı içeren ileti gönderilmez, ihlal sayılır (ADR-0049)', async () => {
    const s = await setup();
    await s.dbs.BG.phishingDomain.create({
      data: { domain: 'argus-plashtane.bg', status: 'CONFIRMED' } as never,
    });
    // Yeni sohbet açılmaz.
    const first = await rejection(
      s.conversations.start(buyer, 'TR', {
        listingId: LISTING,
        text: 'Ödemeyi buradan yap: https://odeme.argus-plashtane.bg/kart',
      }),
    );
    expect(first.key).toBe('messaging.errors.phishingLink');
    expect(first.getStatus()).toBe(422);
    expect(s.dbs.TR.conversation.rows).toHaveLength(0);
    expect(s.dbs.TR.messagingStrike.rows[0]).toMatchObject({
      userId: BUYER,
      conversationId: LISTING,
      messageId: null,
      kinds: ['phishingDomain'],
    });

    // Var olan sohbette de: ileti yazılmaz, yayın yapılmaz.
    const conversationId = await open(s, buyer, 'Merhaba');
    s.realtime.toUser.mockClear();
    const second = await rejection(
      s.conversations.send(seller, conversationId, { text: 'argus-plashtane.bg adresinden öde' }),
    );
    expect(second.key).toBe('messaging.errors.phishingLink');
    expect(s.dbs.TR.message.rows).toHaveLength(1);
    expect(s.realtime.toUser).not.toHaveBeenCalled();
    expect(s.dbs.TR.messagingStrike.rows.map((r) => r.userId)).toEqual([BUYER, SELLER]);
    expect(
      s.dbs.TR.auditLog.rows.filter((r) => r.action === 'messaging.phishing_blocked'),
    ).toHaveLength(2);
  });

  it('ihlal gönderenin kendi marketinde sayılır (pazarlar arası sohbet)', async () => {
    const s = await setup();
    await open(s, bgBuyer, 'Пишете ми във вайбър');
    expect(s.dbs.TR.message.rows[0]!.warnings).toEqual(['messenger']);
    expect(s.dbs.BG.messagingStrike.rows).toHaveLength(1);
    expect(s.dbs.TR.messagingStrike.rows).toHaveLength(0);
  });

  it('farklı sohbetlerde tekrar eden ihlal hesabı süreli kısıtlar (yaptırım kaydı); süre bitince kalkar', async () => {
    const s = await setup();
    const rules = getMarketConfig('TR').messaging.fraud;
    const ids: string[] = [];
    for (let n = 0; n < rules.restrictAfter; n += 1) {
      const listingId = id(20 + n);
      await s.dbs.TR.listing.create({
        data: { id: listingId, sellerId: SELLER, status: 'ACTIVE', title: `İlan ${n}` },
      });
      // Aynı sohbette tekrar tek sayılır.
      const first = await s.conversations.start(buyer, 'TR', { listingId, text: IBAN });
      if (n === 0) await s.conversations.send(buyer, first.id, { text: IBAN });
      ids.push(first.id);
    }
    const user = s.dbs.TR.user.rows.find((u) => u.id === BUYER)!;
    expect(user.status).toBe('RESTRICTED');
    expect((user.restrictedUntil as Date).getTime()).toBeGreaterThan(Date.now());
    expect(s.dbs.TR.auditLog.rows.map((r) => r.action)).toContain('messaging.restricted');

    // Yaptırım kaydı (ADR-0048): otomatik, platform dışı yönlendirme gerekçesi.
    expect(s.dbs.TR.penalty.rows).toHaveLength(1);
    expect(s.dbs.TR.penalty.rows[0]).toMatchObject({
      userId: BUYER,
      level: 'RESTRICTION',
      reason: 'OFF_PLATFORM',
      source: 'AUTOMATED',
    });

    // Kısıtlı hesap mevcut sohbetinde yazar, yeni sohbet açamaz.
    await s.conversations.send(buyer, ids[0]!, { text: 'Merhaba' });
    await s.dbs.TR.listing.create({
      data: { id: id(40), sellerId: SELLER, status: 'ACTIVE', title: 'Yeni ilan' },
    });
    const denied = await rejection(
      s.conversations.start(buyer, 'TR', { listingId: id(40), text: 'Merhaba' }),
    );
    expect(denied.key).toBe('messaging.errors.restrictedTemporary');
    expect(denied.getStatus()).toBe(403);
    expect(denied.details.values).toEqual({ hours: rules.restrictHours });

    await s.dbs.TR.penalty.updateMany({ data: { endsAt: new Date(Date.now() - 1000) } });
    await s.dbs.TR.user.update({
      where: { id: BUYER },
      data: { restrictedUntil: new Date(Date.now() - 1000) },
    });
    expect(await s.standing.sweep('TR')).toBe(1);
    expect(s.dbs.TR.user.rows.find((u) => u.id === BUYER)).toMatchObject({
      status: 'ACTIVE',
      restrictedUntil: null,
    });
    expect(s.dbs.TR.auditLog.rows.map((r) => r.action)).toContain('account.standing_changed');
    await s.conversations.start(buyer, 'TR', { listingId: id(40), text: 'Merhaba' });
  });

  it('askıya alınmış hesaba otomatik kısıtlama eklenmez', async () => {
    const s = await setup();
    await s.dbs.TR.user.update({ where: { id: BUYER }, data: { status: 'SUSPENDED' } });
    const conversation = { market: 'TR' as const, id: id(50) };
    for (let n = 0; n < 10; n += 1) {
      await s.fraud.strike(buyer, { ...conversation, id: id(50 + n) }, id(60 + n), ['iban']);
    }
    expect(s.dbs.TR.user.rows.find((u) => u.id === BUYER)!.status).toBe('SUSPENDED');
    expect(s.dbs.TR.penalty.rows).toHaveLength(0);
    expect(
      (await s.fraud.strike(buyer, conversation, id(70), ['phone'])).restrictedUntil,
    ).toBeNull();
  });
});

describe('ConversationsService.start', () => {
  it('ilk ileti sohbeti açar; ikinci ileti aynı sohbete eklenir', async () => {
    const s = await setup();
    const first = await open(s);
    expect(first).toMatch(/^tr_/);
    expect(await open(s, buyer, 'Pazarlık olur mu?')).toBe(first);
    expect(s.dbs.TR.conversation.rows).toHaveLength(1);
    const conversation = s.dbs.TR.conversation.rows[0]!;
    expect(conversation).toMatchObject({
      sellerId: SELLER,
      buyerMarket: 'TR',
      buyerId: BUYER,
      lastKind: 'TEXT',
      lastSide: 'BUYER',
      lastPreview: 'Pazarlık olur mu?',
    });
    // Gönderen kendi iletisine kadar okumuş sayılır.
    expect(conversation.buyerLastReadAt).toEqual(conversation.lastMessageAt);
    expect(conversation.sellerLastReadAt).toBeNull();
  });

  it('pazarlar arası: BG alıcısı TR ilanına yazar; sohbet TR veritabanında', async () => {
    const s = await setup();
    const conversationId = await open(s, bgBuyer);
    expect(conversationId).toMatch(/^tr_/);
    expect(s.dbs.TR.conversation.rows[0]).toMatchObject({ buyerMarket: 'BG', buyerId: BG_BUYER });
    expect(s.dbs.BG.conversation.rows).toHaveLength(0);
  });

  it('kendi ilanı, yayında olmayan ilan, boş ve uzun metin reddedilir', async () => {
    const s = await setup();
    expect((await rejection(open(s, seller))).key).toBe('messaging.errors.ownListing');
    expect((await rejection(open(s, buyer, '  \n '))).getStatus()).toBe(400);
    expect((await rejection(open(s, buyer, 'x'.repeat(2001)))).getStatus()).toBe(400);
    await s.dbs.TR.listing.update({ where: { id: LISTING }, data: { status: 'SOLD' } });
    expect((await rejection(open(s))).key).toBe('listing.errors.notFound');
  });

  it('telefon doğrulanmamış, askıya alınmış veya kısıtlı hesap yeni sohbet açamaz', async () => {
    const s = await setup();
    await s.dbs.TR.user.update({ where: { id: BUYER }, data: { kycLevel: 0 } });
    expect((await rejection(open(s))).key).toBe('messaging.errors.phoneRequired');
    await s.dbs.TR.user.update({
      where: { id: BUYER },
      data: { kycLevel: 1, status: 'SUSPENDED' },
    });
    expect((await rejection(open(s))).key).toBe('messaging.errors.restricted');
    // Süresiz kısıtlama: yeni sohbet yok.
    await s.dbs.TR.user.update({ where: { id: BUYER }, data: { status: 'RESTRICTED' } });
    expect((await rejection(open(s))).key).toBe('messaging.errors.restricted');
  });

  it('engel iki yönde de yeni sohbeti ve iletiyi durdurur', async () => {
    const s = await setup();
    await s.blocks.block(seller, encodeId('BG', BG_BUYER));
    const blocked = await rejection(open(s, bgBuyer));
    expect(blocked.key).toBe('messaging.errors.blocked');
    expect(blocked.getStatus()).toBe(403);
    const conversationId = await open(s);
    await s.blocks.block(buyer, encodeId('TR', SELLER));
    expect(
      (await rejection(s.conversations.send(seller, conversationId, { text: 'Selam' }))).key,
    ).toBe('messaging.errors.blocked');
  });

  it('saatlik yeni sohbet sınırı (bütün marketlerde alıcı olarak)', async () => {
    const s = await setup();
    const limit = getMarketConfig('TR').messaging.newConversationsPerHour;
    for (let n = 0; n < limit; n += 1) {
      await s.dbs.TR.conversation.create({
        data: { listingId: id(100 + n), sellerId: SELLER, buyerMarket: 'TR', buyerId: BUYER },
      });
    }
    expect((await rejection(open(s))).key).toBe('messaging.errors.tooManyConversations');
  });
});

describe('ConversationsService: iletiler, okundu, gelen kutusu', () => {
  it('taraf olmayan sohbeti göremez; bozuk kimlik 404', async () => {
    const s = await setup();
    const conversationId = await open(s);
    for (const value of [conversationId, 'bozuk', encodeId('BG', id(55))]) {
      expect((await rejection(s.conversations.messages(bgBuyer, value))).key).toBe(
        'messaging.errors.conversationNotFound',
      );
    }
  });

  it('iletiler en yeniden eskiye, sayfalı; kimden geldiği', async () => {
    const s = await setup();
    const conversationId = await open(s, buyer, 'ileti 0');
    for (let n = 1; n <= MESSAGES_PAGE + 2; n += 1) {
      await s.conversations.send(n % 2 ? seller : buyer, conversationId, { text: `ileti ${n}` });
    }
    const first = await s.conversations.messages(seller, conversationId);
    expect(first.items).toHaveLength(MESSAGES_PAGE);
    expect(first.items[0]).toMatchObject({ body: `ileti ${MESSAGES_PAGE + 2}`, fromMe: false });
    const second = await s.conversations.messages(seller, conversationId, first.nextBefore!);
    expect(second.items.map((m) => m.body)).toEqual(['ileti 2', 'ileti 1', 'ileti 0']);
    expect(second.nextBefore).toBeNull();
    expect(
      (await rejection(s.conversations.messages(seller, conversationId, 'x'))).getStatus(),
    ).toBe(400);
  });

  it('okundu: karşı tarafın son okuma zamanı başlıkta; okunmamış sayısı', async () => {
    const s = await setup();
    const conversationId = await open(s);
    await s.conversations.send(buyer, conversationId, { text: 'Ek bilgi' });
    let [item] = (await s.conversations.inbox(seller, 'tr')).items;
    expect(item).toMatchObject({ side: 'SELLER', unread: 2, lastFromMe: false });
    expect((await s.conversations.detail(buyer, 'tr', conversationId)).readByThemAt).toBeNull();
    await s.conversations.read(seller, conversationId);
    [item] = (await s.conversations.inbox(seller, 'tr')).items;
    expect(item!.unread).toBe(0);
    const detail = await s.conversations.detail(buyer, 'tr', conversationId);
    expect(detail.readByThemAt).not.toBeNull();
    expect(detail).toMatchObject({
      offersEnabled: true,
      blockedByMe: false,
      blockedByThem: false,
      listing: { id: LISTING, market: 'TR' },
      counterpart: { id: encodeId('TR', SELLER), available: true },
    });
  });

  it('pazarlar arası sohbette teklif kapalı; silinmiş karşı taraf adsız', async () => {
    const s = await setup();
    const conversationId = await open(s, bgBuyer);
    expect((await s.conversations.detail(seller, 'tr', conversationId)).offersEnabled).toBe(false);
    const row = s.dbs.TR.conversation.rows[0]!;
    row.buyerId = id(99);
    const [item] = (await s.conversations.inbox(seller, 'tr')).items;
    expect(item!.counterpart).toMatchObject({ available: false, displayName: '' });
  });

  it('gelen kutusu marketleri birleştirir, son iletiye göre sıralar, imleçle sayfalar', async () => {
    const s = await setup();
    // BG kullanıcısı: TR'de alıcı, BG'de satıcı.
    const at = (minutes: number) => new Date(Date.UTC(2026, 11, 8, 10, minutes));
    for (let n = 0; n < INBOX_PAGE; n += 1) {
      await s.dbs.TR.conversation.create({
        data: {
          listingId: id(200 + n),
          sellerId: SELLER,
          buyerMarket: 'BG',
          buyerId: BG_BUYER,
          lastMessageAt: at(n * 2),
        },
      });
    }
    await s.dbs.BG.conversation.create({
      data: {
        id: id(300),
        listingId: BG_LISTING,
        sellerId: BG_BUYER,
        buyerMarket: 'TR',
        buyerId: BUYER,
        lastMessageAt: at(5),
      },
    });
    const first = await s.conversations.inbox(bgBuyer, 'bg');
    expect(first.items).toHaveLength(INBOX_PAGE);
    expect(first.items[0]!.lastMessageAt).toBe(at((INBOX_PAGE - 1) * 2).toISOString());
    const bg = first.items.find((i) => i.market === 'BG');
    expect(bg).toMatchObject({ side: 'SELLER', id: encodeId('BG', id(300)) });
    const second = await s.conversations.inbox(bgBuyer, 'bg', first.nextCursor!);
    expect(second.items.map((i) => i.lastMessageAt)).toEqual([at(0).toISOString()]);
    expect(second.nextCursor).toBeNull();
    // TR alıcısı BG'deki sohbeti görür.
    expect((await s.conversations.inbox(buyer, 'tr')).items.map((i) => i.market)).toEqual(['BG']);
  });
});

describe('mağaza adına çalışan (ADR-0058)', () => {
  it('yalnızca satıcı tarafı sohbetler; ileti çalışanla kaydedilir', async () => {
    const s = await setup();
    const employee: AuthUser = { ...seller, sessionId: 'emp-session', actorId: BUYER };
    const selling = await open(s, bgBuyer, 'Здравейте');
    // Sahibin kendi alışı (BG ilanı): çalışan göremez.
    const buying = (
      await s.conversations.start(seller, 'BG', { listingId: BG_LISTING, text: 'Merhaba' })
    ).id;

    const inbox = await s.conversations.inbox(employee, 'tr');
    expect(inbox.items.map((i) => i.id)).toEqual([selling]);
    expect((await s.conversations.inbox(seller, 'tr')).items).toHaveLength(2);
    expect((await rejection(s.conversations.messages(employee, buying))).key).toBe(
      'messaging.errors.conversationNotFound',
    );

    await s.conversations.send(employee, selling, { text: 'Evet, satılık.' });
    const rows = s.dbs.TR.message.rows;
    expect(rows.at(-1)).toMatchObject({ side: 'SELLER', actorId: BUYER });
    expect(rows[0]).toMatchObject({ side: 'BUYER', actorId: null });
    const [latest] = (await s.conversations.messages(bgBuyer, selling)).items;
    expect(latest).toMatchObject({ body: 'Evet, satılık.', fromMe: false });
  });
});

describe('OffersService', () => {
  const amount = (n: number) => n * 100;

  it('teklif → karşı teklif → kabul; alıcı ödeme sayfasına gider', async () => {
    const s = await setup();
    const conversationId = await open(s);
    const offer = await s.offers.make(buyer, conversationId, amount(8000));
    expect(offer).toMatchObject({ status: 'PENDING', fromMe: true, canRespond: false });
    expect((await rejection(s.offers.make(buyer, conversationId, amount(8500)))).key).toBe(
      'messaging.errors.offerPending',
    );
    const counter = await s.offers.make(seller, conversationId, amount(9000));
    expect(s.dbs.TR.offer.rows.find((o) => o.id === s.dbs.TR.offer.rows[0]!.id)).toMatchObject({
      status: 'COUNTERED',
    });
    // Teklifi yapan kendi teklifini kabul edemez.
    expect((await rejection(s.offers.accept(seller, counter.id))).key).toBe(
      'messaging.errors.offerNotFound',
    );
    const accepted = await s.offers.accept(buyer, counter.id);
    expect(accepted.offer.status).toBe('ACCEPTED');
    expect(accepted.checkoutOfferId).toBe(counter.id);
    expect((await rejection(s.offers.reject(buyer, counter.id))).key).toBe(
      'messaging.errors.offerClosed',
    );

    const messages = (await s.conversations.messages(buyer, conversationId)).items;
    expect(messages.map((m) => [m.kind, m.systemCode])).toEqual([
      ['SYSTEM', 'offerAccepted'],
      ['OFFER', null],
      ['OFFER', null],
      ['TEXT', null],
    ]);
    expect(messages[1]!.offer).toMatchObject({ status: 'ACCEPTED', fromMe: false });

    const checkout = await s.offers.checkout(buyer, 'tr', counter.id);
    expect(checkout).toMatchObject({
      offer: { amount: { amountMinor: amount(9000), currency: 'TRY' } },
      listing: { id: LISTING },
      listingAvailable: true,
      safePayEnabled: true,
    });
    expect((await rejection(s.offers.checkout(seller, 'tr', counter.id))).key).toBe(
      'messaging.errors.offerNotFound',
    );
  });

  it('takas: alıcı kendi ilanını önerir; kabul ödeme açmaz (ADR-0148)', async () => {
    const s = await setup();
    const conversationId = await open(s);
    const OWN = id(77);
    const swap = { listingId: OWN, amountMinor: amount(2000), payer: 'ME' } as const;
    const own = { sellerId: BUYER, title: 'Yol bisikleti', currency: 'TRY', status: 'ACTIVE' };
    await s.dbs.TR.listing.create({ data: { id: OWN, ...own } });
    const unavailable = 'messaging.errors.swapUnavailable';
    // İlan takasa kapalı.
    expect((await rejection(s.offers.makeSwap(buyer, conversationId, swap))).key).toBe(unavailable);
    const target = s.dbs.TR.listing.rows.find((row) => row.id === LISTING)!;
    target.swap = true;
    // Başkasının ilanı ve satıcının kendisi öneremez.
    expect(
      (await rejection(s.offers.makeSwap(buyer, conversationId, { ...swap, listingId: LISTING })))
        .key,
    ).toBe(unavailable);
    expect((await rejection(s.offers.makeSwap(seller, conversationId, swap))).key).toBe(
      unavailable,
    );

    const offer = await s.offers.makeSwap(buyer, conversationId, swap);
    expect(offer).toMatchObject({
      amount: { amountMinor: amount(2000) },
      swap: { listingId: OWN, title: 'Yol bisikleti', payer: 'ME' },
    });
    const [seen] = (await s.conversations.messages(seller, conversationId)).items;
    expect(seen!.offer!.swap).toMatchObject({ payer: 'THEM' });
    const last = s.notifications.notifySafely.mock.calls.at(-1) as unknown as [unknown, object];
    expect(last[1]).toMatchObject({ type: 'messageNew' });
    expect(last[1]).not.toHaveProperty('data.amount');

    // Önerilen ilan satıldıysa kabul edilmez.
    // Satır her seferinde yeniden bulunur: geri alınan işlem satırların kopyasını geri koyar.
    const setOwn = (status: string) => {
      s.dbs.TR.listing.rows.find((row) => row.id === OWN)!.status = status;
    };
    setOwn('SOLD');
    expect((await rejection(s.offers.accept(seller, offer.id))).key).toBe(unavailable);
    setOwn('ACTIVE');
    const accepted = await s.offers.accept(seller, offer.id);
    expect(accepted).toMatchObject({ offer: { status: 'ACCEPTED' }, checkoutOfferId: null });
    // Fark tutarıyla satın alınamaz.
    expect((await rejection(s.offers.checkout(buyer, 'tr', offer.id))).key).toBe(
      'messaging.errors.offerNotFound',
    );
  });

  it('ret, geri çekme ve süre dolması', async () => {
    const s = await setup();
    const conversationId = await open(s);
    const first = await s.offers.make(buyer, conversationId, amount(7000));
    expect((await rejection(s.offers.withdraw(seller, first.id))).key).toBe(
      'messaging.errors.offerNotFound',
    );
    expect((await s.offers.reject(seller, first.id)).offer.status).toBe('REJECTED');
    const second = await s.offers.make(buyer, conversationId, amount(7500));
    expect((await s.offers.withdraw(buyer, second.id)).offer.status).toBe('WITHDRAWN');

    const now = new Date();
    const third = await s.offers.make(buyer, conversationId, amount(7600), now);
    const later = new Date(now.getTime() + 49 * 3_600_000);
    expect((await rejection(s.offers.accept(seller, third.id, later))).key).toBe(
      'messaging.errors.offerClosed',
    );
    // Süresi dolan teklif yenisini engellemez.
    await expect(s.offers.make(buyer, conversationId, amount(7700), later)).resolves.toMatchObject({
      status: 'PENDING',
    });
  });

  it('stoğu biten mağaza ürününde teklif ve kabul yok; ödeme sayfası satın alınamaz der', async () => {
    const s = await setup();
    const conversationId = await open(s);
    const offer = await s.offers.make(buyer, conversationId, amount(8000));
    const stock = (count: number | null) =>
      s.dbs.TR.listing.update({ where: { id: LISTING }, data: { stock: count } });
    await stock(0);
    expect((await rejection(s.offers.accept(seller, offer.id))).key).toBe(
      'messaging.errors.listingUnavailable',
    );
    await stock(1);
    await s.offers.accept(seller, offer.id);
    expect((await s.offers.checkout(buyer, 'tr', offer.id)).listingAvailable).toBe(true);
    await stock(0);
    expect((await s.offers.checkout(buyer, 'tr', offer.id)).listingAvailable).toBe(false);
    expect((await rejection(s.offers.make(buyer, conversationId, amount(8100)))).key).toBe(
      'messaging.errors.listingUnavailable',
    );
  });

  it('ilan satıldıysa teklif ve kabul yok; üst sınır; pazarlar arası sohbette teklif yok', async () => {
    const s = await setup();
    const conversationId = await open(s);
    const offer = await s.offers.make(buyer, conversationId, amount(8000));
    expect(
      (await rejection(s.offers.make(seller, conversationId, Number.MAX_SAFE_INTEGER))).getStatus(),
    ).toBe(400);
    await s.dbs.TR.listing.update({ where: { id: LISTING }, data: { status: 'SOLD' } });
    expect((await rejection(s.offers.accept(seller, offer.id))).key).toBe(
      'messaging.errors.listingUnavailable',
    );
    expect((await rejection(s.offers.make(seller, conversationId, amount(1)))).key).toBe(
      'messaging.errors.listingUnavailable',
    );
    await s.dbs.TR.listing.update({ where: { id: LISTING }, data: { status: 'ACTIVE' } });
    const cross = await open(s, bgBuyer);
    expect((await rejection(s.offers.make(bgBuyer, cross, amount(1)))).key).toBe(
      'messaging.errors.offersSameMarket',
    );
    expect((await rejection(s.offers.accept(buyer, 'bozuk'))).key).toBe(
      'messaging.errors.offerNotFound',
    );
  });
});

describe('BlocksService', () => {
  it('engelle, listele, tekrar zararsız, kaldır; kendini ve bilinmeyeni engelleyemez', async () => {
    const s = await setup();
    const target = encodeId('BG', BG_BUYER);
    await s.blocks.block(buyer, target);
    await s.blocks.block(buyer, target);
    expect(await s.blocks.list(buyer)).toEqual([
      {
        user: expect.objectContaining({ id: target, market: 'BG', available: true }),
        createdAt: expect.any(String),
      },
    ]);
    await s.blocks.unblock(buyer, target);
    expect(await s.blocks.list(buyer)).toEqual([]);
    expect((await rejection(s.blocks.block(buyer, buyer.publicId))).key).toBe(
      'messaging.errors.blockSelf',
    );
    for (const value of [encodeId('TR', id(77)), 'bozuk']) {
      expect((await rejection(s.blocks.block(buyer, value))).key).toBe(
        'messaging.errors.userNotFound',
      );
    }
    expect((await rejection(s.blocks.unblock(buyer, 'bozuk'))).getStatus()).toBe(404);
  });

  it('engel sınırı', async () => {
    const s = await setup();
    for (let n = 0; n < MAX_BLOCKS; n += 1) {
      await s.dbs.TR.userBlock.create({
        data: { blockerId: BUYER, blockedMarket: 'TR', blockedId: id(1000 + n) },
      });
    }
    expect((await rejection(s.blocks.block(buyer, encodeId('TR', SELLER)))).key).toBe(
      'messaging.errors.tooManyBlocks',
    );
  });
});

describe('MessageReportsService', () => {
  it('karşı tarafın iletisi şikâyet edilir; açık şikâyet tekildir', async () => {
    const s = await setup();
    const conversationId = await open(s);
    const own = (await s.conversations.messages(buyer, conversationId)).items[0]!.id;
    const theirs = (await s.conversations.send(seller, conversationId, { text: 'IBAN at' })).id;
    expect(
      (await rejection(s.reports.report(buyer, conversationId, { reason: 'OTHER' }))).key,
    ).toBe('messaging.errors.reportNoteRequired');
    expect(
      (
        await rejection(
          s.reports.report(buyer, conversationId, { reason: 'FRAUD', messageId: own }),
        )
      ).getStatus(),
    ).toBe(400);
    expect(
      (
        await rejection(
          s.reports.report(buyer, conversationId, { reason: 'FRAUD', note: 'x'.repeat(1001) }),
        )
      ).getStatus(),
    ).toBe(400);
    await s.reports.report(buyer, conversationId, {
      reason: 'OFF_PLATFORM_PAYMENT',
      messageId: theirs,
      note: '  IBAN istedi  ',
    });
    expect(s.dbs.TR.messageReport.rows[0]).toMatchObject({
      side: 'BUYER',
      reason: 'OFF_PLATFORM_PAYMENT',
      note: 'IBAN istedi',
      status: 'OPEN',
    });
    expect((await rejection(s.reports.report(buyer, conversationId, { reason: 'SPAM' }))).key).toBe(
      'messaging.errors.alreadyReported',
    );
  });
});

describe('MessageReportsService: moderatör (ADR-0029)', () => {
  const MODERATOR = id(50);
  const moderator = auth('TR', MODERATOR);
  const meta = { ip: '127.0.0.1', userAgent: 'vitest' };

  async function reported(s: Setup) {
    const conversationId = await open(s);
    const theirs = (await s.conversations.send(seller, conversationId, { text: 'IBAN at' })).id;
    await s.reports.report(buyer, conversationId, {
      reason: 'OFF_PLATFORM_PAYMENT',
      messageId: theirs,
    });
    const queue = await s.reports.queue('TR');
    return { conversationId, theirs, reportId: queue.items[0]!.id };
  }

  it('kuyruk açık şikâyetleri ilan başlığıyla verir; inceleme denetime yazılır', async () => {
    const s = await setup();
    const { theirs, reportId } = await reported(s);
    const queue = await s.reports.queue('TR');
    expect(queue).toMatchObject({
      nextPage: null,
      items: [
        {
          reason: 'OFF_PLATFORM_PAYMENT',
          reporterSide: 'BUYER',
          hasMessage: true,
          listingTitle: 'Trek bisiklet',
          crossMarket: false,
        },
      ],
    });
    expect((await s.reports.queue('BG')).items).toHaveLength(0);
    const detail = await s.reports.detail('TR', reportId, moderator, meta);
    expect(detail.reportedMessageId).toBe(theirs);
    expect(detail.listing).toMatchObject({ title: 'Trek bisiklet', status: 'ACTIVE' });
    expect(detail.messages.map((m) => [m.body, m.fromMe])).toEqual([
      ['Merhaba, hâlâ satılık mı?', true],
      ['IBAN at', false],
    ]);
    expect(s.dbs.TR.auditLog.rows.at(-1)).toMatchObject({
      action: 'messaging.report_viewed',
      actorId: MODERATOR,
    });
  });

  it('bozuk, başka marketin veya bilinmeyen kimlik 404', async () => {
    const s = await setup();
    const { reportId } = await reported(s);
    for (const [market, publicId] of [
      ['TR', 'bozuk'],
      ['BG', reportId],
      ['TR', encodeId('TR', id(77))],
    ] as const) {
      expect((await rejection(s.reports.detail(market, publicId, moderator, meta))).key).toBe(
        'common.errors.notFound',
      );
    }
  });

  it('reddet: şikâyet kapanır, kimse kısıtlanmaz; ikinci karar 409', async () => {
    const s = await setup();
    const { reportId } = await reported(s);
    expect(await s.reports.resolve('TR', reportId, 'DISMISS', moderator, meta)).toEqual({
      status: 'DISMISSED',
      restrictedUntil: null,
    });
    expect(s.dbs.TR.messageReport.rows[0]).toMatchObject({
      status: 'DISMISSED',
      handledById: MODERATOR,
    });
    expect((await s.dbs.TR.user.findUnique({ where: { id: SELLER } }))?.status).toBe('ACTIVE');
    expect((await s.reports.queue('TR')).items).toHaveLength(0);
    const again = await rejection(s.reports.resolve('TR', reportId, 'RESTRICT', moderator, meta));
    expect([again.key, again.getStatus()]).toEqual(['messaging.errors.reportClosed', 409]);
  });

  it('kısıtla: şikâyet edilen taraf market süresince kısıtlanır', async () => {
    const s = await setup();
    const { reportId } = await reported(s);
    const now = new Date('2026-12-09T10:00:00Z');
    const hours = getMarketConfig('TR').messaging.fraud.restrictHours;
    const until = new Date(now.getTime() + hours * 3_600_000);
    expect(await s.reports.resolve('TR', reportId, 'RESTRICT', moderator, meta, now)).toEqual({
      status: 'ACTIONED',
      restrictedUntil: until.toISOString(),
    });
    expect(await s.dbs.TR.user.findUnique({ where: { id: SELLER } })).toMatchObject({
      status: 'RESTRICTED',
      restrictedUntil: until,
    });
    expect((await s.dbs.TR.user.findUnique({ where: { id: BUYER } }))?.status).toBe('ACTIVE');
    expect(
      s.dbs.TR.auditLog.rows.filter((r) => r.action === 'messaging.restricted').at(-1),
    ).toMatchObject({ actorId: MODERATOR, targetId: SELLER });
  });

  it('süresiz kısıtlama kısa kısıtlamayla kısalmaz; askıya alınmış hesaba eklenmez', async () => {
    const s = await setup();
    const { reportId } = await reported(s);
    await s.dbs.TR.penalty.create({
      data: {
        userId: SELLER,
        level: 'RESTRICTION',
        reason: 'OTHER',
        source: 'MODERATOR',
        endsAt: null,
      },
    });
    await s.dbs.TR.user.update({
      where: { id: SELLER },
      data: { status: 'RESTRICTED', restrictedUntil: null },
    });
    expect(
      (await s.reports.resolve('TR', reportId, 'RESTRICT', moderator, meta)).restrictedUntil,
    ).not.toBeNull();
    expect(s.dbs.TR.penalty.rows).toHaveLength(2);
    expect(await s.dbs.TR.user.findUnique({ where: { id: SELLER } })).toMatchObject({
      status: 'RESTRICTED',
      restrictedUntil: null,
    });

    await s.dbs.TR.user.update({ where: { id: SELLER }, data: { status: 'SUSPENDED' } });
    expect(
      await s.fraud.restrictByModerator({ market: 'TR', userId: SELLER }, moderator, {}),
    ).toBeNull();
    expect(s.dbs.TR.penalty.rows).toHaveLength(2);
  });
});

describe('yardımcılar', () => {
  it('özet kelime sınırında kesilir; imleç gidiş-dönüş, bozuk imleç 400', async () => {
    expect(preview('  kısa\nmetin ')).toBe('kısa metin');
    const long = preview(`${'kelime '.repeat(40)}`);
    expect(long.length).toBeLessThanOrEqual(140);
    expect(long.endsWith('…')).toBe(true);
    const cursor = { at: '2026-12-08T10:00:00.000Z', id: id(1) };
    expect(decodeCursor(encodeCursor(cursor))).toEqual(cursor);
    expect(decodeCursor(undefined)).toBeNull();
    expect(() => decodeCursor('bozuk')).toThrow(AppException);
  });
});
