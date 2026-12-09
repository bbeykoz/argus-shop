import { memoryRouter } from '../../test/memory-db.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import {
  deleteMessagingRecords,
  deleteSellerConversations,
  exportConversations,
  redactBuyerMessages,
} from './messaging-privacy.js';

const id = (n: number) => `0193a5b2-7c1e-7f00-8a00-${String(n).padStart(12, '0')}`;
const SELLER = id(1);
const BUYER = id(2);
const OTHER_SELLER = id(3);
const LISTING = id(10);
const BG_LISTING = id(11);
const AT = new Date('2026-12-09T10:00:00Z');

/**
 * TR alıcısı (BUYER): kendi marketinde SELLER'ın ilanına ve BG'de OTHER_SELLER'ın ilanına yazmış.
 * SELLER da (TR) kendi ilanında alıcıya yanıt vermiş.
 */
async function setup() {
  const { dbs, router } = memoryRouter();
  const databases = router as unknown as DatabaseRouter;
  await dbs.TR.listing.create({ data: { id: LISTING, sellerId: SELLER, title: 'Trek bisiklet' } });
  await dbs.BG.listing.create({
    data: { id: BG_LISTING, sellerId: OTHER_SELLER, title: 'Колело' },
  });
  await dbs.TR.profile.create({ data: { userId: SELLER, displayName: 'Ali' } });
  await dbs.TR.profile.create({ data: { userId: BUYER, displayName: 'Ayşe' } });
  await dbs.BG.profile.create({ data: { userId: OTHER_SELLER, displayName: 'Иван' } });
  const tr = await dbs.TR.conversation.create({
    data: {
      listingId: LISTING,
      sellerId: SELLER,
      buyerMarket: 'TR',
      buyerId: BUYER,
      lastSide: 'BUYER',
      lastKind: 'TEXT',
      lastPreview: 'IBAN TR12',
    },
  });
  const bg = await dbs.BG.conversation.create({
    data: {
      listingId: BG_LISTING,
      sellerId: OTHER_SELLER,
      buyerMarket: 'TR',
      buyerId: BUYER,
      lastSide: 'SELLER',
      lastKind: 'TEXT',
      lastPreview: 'Да',
    },
  });
  const offer = await dbs.TR.offer.create({
    data: {
      conversationId: tr.id,
      listingId: LISTING,
      side: 'BUYER',
      amountMinor: 900_000n,
      currency: 'TRY',
      status: 'PENDING',
      expiresAt: AT,
    },
  });
  const message = (db: typeof dbs.TR, data: Record<string, unknown>) =>
    db.message.create({ data: { createdAt: AT, ...data } });
  await message(dbs.TR, { conversationId: tr.id, side: 'BUYER', kind: 'TEXT', body: 'Merhaba' });
  await message(dbs.TR, { conversationId: tr.id, side: 'SELLER', kind: 'TEXT', body: 'Buyrun' });
  await message(dbs.TR, {
    conversationId: tr.id,
    side: 'BUYER',
    kind: 'PHOTO',
    photoKey: 'messages/tr/c1/p1',
  });
  await message(dbs.TR, {
    conversationId: tr.id,
    side: 'SELLER',
    kind: 'PHOTO',
    photoKey: 'messages/tr/c1/p2',
  });
  await message(dbs.TR, {
    conversationId: tr.id,
    side: 'BUYER',
    kind: 'OFFER',
    offerId: offer.id,
  });
  await message(dbs.TR, {
    conversationId: tr.id,
    side: 'BUYER',
    kind: 'TEXT',
    body: 'IBAN TR12',
    warnings: ['iban'],
  });
  await message(dbs.BG, { conversationId: bg.id, side: 'BUYER', kind: 'TEXT', body: 'Здравей' });
  await message(dbs.BG, { conversationId: bg.id, side: 'SELLER', kind: 'TEXT', body: 'Да' });
  await dbs.TR.messageReport.create({
    data: { conversationId: tr.id, side: 'BUYER', reason: 'FRAUD', note: 'adım Ayşe' },
  });
  return { dbs, databases, tr, bg };
}

describe('redactBuyerMessages', () => {
  it('her markette alıcının metin ve fotoğraflarını içeriksizleştirir; karşı taraf ve teklif kalır', async () => {
    const { dbs, databases, tr, bg } = await setup();
    const files = await redactBuyerMessages(databases, 'TR', BUYER, AT);
    expect(files).toEqual(['messages/tr/c1/p1-320.webp', 'messages/tr/c1/p1-1600.webp']);
    const rows = dbs.TR.message.rows.map((m) => [m.side, m.kind, m.body, m.photoKey, m.redactedAt]);
    expect(rows).toEqual([
      ['BUYER', 'TEXT', null, null, AT],
      ['SELLER', 'TEXT', 'Buyrun', null, null],
      ['BUYER', 'PHOTO', null, null, AT],
      ['SELLER', 'PHOTO', null, 'messages/tr/c1/p2', null],
      ['BUYER', 'OFFER', null, null, null],
      ['BUYER', 'TEXT', null, null, AT],
    ]);
    expect(dbs.TR.message.rows.at(-1)?.warnings).toEqual([]);
    expect(dbs.TR.offer.rows).toHaveLength(1);
    expect(dbs.BG.message.rows.map((m) => m.body)).toEqual([null, 'Да']);
    expect(await dbs.TR.conversation.findUnique({ where: { id: tr.id } })).toMatchObject({
      lastPreview: '',
      lastKind: 'TEXT',
    });
    expect((await dbs.BG.conversation.findUnique({ where: { id: bg.id } }))?.lastPreview).toBe(
      'Да',
    );
    expect(dbs.TR.messageReport.rows[0]?.note).toBeNull();
    // Tekrar çalıştırılabilir: ikinci çağrı aynı sonucu bozmaz.
    expect(await redactBuyerMessages(databases, 'TR', BUYER, new Date())).toEqual([]);
    expect(dbs.TR.message.rows[0]?.redactedAt).toEqual(AT);
  });

  it('başka marketteki aynı kimlik etkilenmez', async () => {
    const { dbs, databases } = await setup();
    await redactBuyerMessages(databases, 'BG', BUYER, AT);
    expect(dbs.TR.message.rows[0]?.body).toBe('Merhaba');
  });
});

describe('deleteSellerConversations', () => {
  it('satıcının ilanlarındaki sohbetleri iki tarafın fotoğraflarıyla siler', async () => {
    const { dbs } = await setup();
    const files = await deleteSellerConversations(dbs.TR as never, SELLER);
    expect(files).toEqual([
      'messages/tr/c1/p1-320.webp',
      'messages/tr/c1/p1-1600.webp',
      'messages/tr/c1/p2-320.webp',
      'messages/tr/c1/p2-1600.webp',
    ]);
    for (const table of ['conversation', 'message', 'offer', 'messageReport'] as const) {
      expect(dbs.TR[table].rows).toHaveLength(0);
    }
    expect(dbs.BG.conversation.rows).toHaveLength(1);
    expect(await deleteSellerConversations(dbs.BG as never, SELLER)).toEqual([]);
  });
});

describe('deleteMessagingRecords', () => {
  it('ihlal, engel, bildirim, tercih ve cihaz kayıtlarını siler', async () => {
    const { dbs } = await setup();
    const db = dbs.TR;
    await db.messagingStrike.create({
      data: {
        userId: BUYER,
        conversationMarket: 'TR',
        conversationId: id(20),
        messageId: id(21),
        kinds: ['iban'],
      },
    });
    await db.userBlock.create({
      data: { blockerId: BUYER, blockedMarket: 'TR', blockedId: SELLER },
    });
    await db.userBlock.create({
      data: { blockerId: SELLER, blockedMarket: 'TR', blockedId: BUYER },
    });
    const n = await db.notification.create({
      data: { userId: BUYER, type: 'messageNew', data: {}, inApp: true },
    });
    await db.notificationDelivery.create({
      data: { notificationId: n.id, userId: BUYER, channel: 'EMAIL', dueAt: AT },
    });
    await db.notificationPreference.create({
      data: { userId: BUYER, category: 'offers', channel: 'SMS', enabled: true },
    });
    await db.pushDevice.create({
      data: { userId: BUYER, platform: 'IOS', tokenHash: 'h', tokenEnc: 'e' },
    });
    await deleteMessagingRecords(db as never, BUYER);
    for (const table of [
      'messagingStrike',
      'notification',
      'notificationDelivery',
      'notificationPreference',
      'pushDevice',
    ] as const) {
      expect(db[table].rows).toHaveLength(0);
    }
    expect(db.userBlock.rows.map((b) => b.blockerId)).toEqual([SELLER]);
  });
});

describe('exportConversations', () => {
  const name =
    (dbs: Awaited<ReturnType<typeof setup>>['dbs']) => async (m: 'TR' | 'BG', u: string) =>
      ((await dbs[m].profile.findUnique({ where: { userId: u } }))?.displayName as string) ?? null;

  it('alıcı: her marketteki sohbetler, iki tarafın metni, teklif; fotoğraf yalnızca dosya adı', async () => {
    const { dbs, databases } = await setup();
    const result = await exportConversations(databases, 'TR', BUYER, name(dbs));
    expect(result.map((c) => [c.market, c.role, c.listingTitle, c.counterpart])).toEqual([
      ['TR', 'BUYER', 'Trek bisiklet', 'Ali'],
      ['BG', 'BUYER', 'Колело', 'Иван'],
    ]);
    const messages = result[0]!.messages;
    expect(messages.map((m) => [m.fromMe, m.kind, m.text, m.photo])).toEqual([
      [true, 'TEXT', 'Merhaba', null],
      [false, 'TEXT', 'Buyrun', null],
      [true, 'PHOTO', null, 'p1.webp'],
      [false, 'PHOTO', null, 'p2.webp'],
      [true, 'OFFER', null, null],
      [true, 'TEXT', 'IBAN TR12', null],
    ]);
    expect(messages[4]?.offer).toEqual({
      amountMinor: 900_000,
      currency: 'TRY',
      status: 'PENDING',
    });
    expect(JSON.stringify(result)).not.toContain('messages/tr');
  });

  it('satıcı: kendi marketindeki ilanlarının sohbetleri; karşı taraf alıcı', async () => {
    const { dbs, databases } = await setup();
    const result = await exportConversations(databases, 'TR', SELLER, name(dbs));
    expect(result.map((c) => [c.market, c.role, c.counterpart])).toEqual([
      ['TR', 'SELLER', 'Ayşe'],
    ]);
    expect(result[0]!.messages[0]).toMatchObject({ fromMe: false, text: 'Merhaba' });
  });
});
