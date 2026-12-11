import { encodeId } from '@argus/types';
import sharp from 'sharp';
import { memoryRouter } from '../../test/memory-db.js';
import { rejection } from '../../test/kyc-helpers.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import type { ListingsService } from '../listings/listings.service.js';
import type { OcrService } from '../moderation/ocr.service.js';
import type { RealtimePublisher } from '../realtime/realtime.publisher.js';
import type { StorageService } from '../storage/storage.service.js';
import { testEnv } from '../test-env.js';
import type { BlocksService } from './blocks.service.js';
import { ConversationsService } from './conversations.service.js';
import type { MessagingNotifier } from './messaging-notifier.service.js';
import { MessagePhotosService, messageUploadPrefix } from './message-photos.service.js';
import { MessagingFraudService } from './messaging-fraud.service.js';
import { PhishingBlocklist } from '../phishing/phishing-blocklist.service.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import { StandingService } from '../penalties/standing.service.js';

const id = (n: number) => `0193a5b2-7c1e-7f00-8a00-${String(n).padStart(12, '0')}`;
const SELLER = id(1);
const BUYER = id(2);
const CONVERSATION = id(20);
const buyer: AuthUser = {
  userId: BUYER,
  market: 'TR',
  publicId: encodeId('TR', BUYER),
  sessionId: 's',
};
const conversationId = encodeId('TR', CONVERSATION);
const prefix = messageUploadPrefix('TR', CONVERSATION);

async function setup(ocrText: string | null = null) {
  const { dbs, router } = memoryRouter();
  const databases = router as unknown as DatabaseRouter;
  for (const userId of [SELLER, BUYER]) {
    await dbs.TR.user.create({
      data: { id: userId, emailHash: `h:${userId}`, status: 'ACTIVE', kycLevel: 1 },
    });
  }
  await dbs.TR.conversation.create({
    data: {
      id: CONVERSATION,
      listingId: id(10),
      sellerId: SELLER,
      buyerMarket: 'TR',
      buyerId: BUYER,
    },
  });
  const objects = new Map<string, { body: Uint8Array; contentType: string }>();
  const storage = {
    objects,
    createUpload: vi.fn(async (key: string, contentType: string, size: number) => ({
      key,
      uploadUrl: `https://s3.test/${key}`,
      headers: { 'Content-Type': contentType, 'Content-Length': String(size) },
      expiresIn: 600,
    })),
    head: vi.fn(async (key: string) => {
      const object = objects.get(key);
      return object ? { contentType: object.contentType, size: object.body.length } : undefined;
    }),
    get: vi.fn(async (key: string) => objects.get(key)!.body),
    put: vi.fn(async (key: string, body: Uint8Array, contentType: string) => {
      objects.set(key, { body, contentType });
    }),
    delete: vi.fn(async (key: string) => void objects.delete(key)),
    createDownload: vi.fn(async (key: string) => `https://s3.test/${key}?sig`),
  };
  const env = testEnv();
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
  const realtime = { toUser: vi.fn() };
  const blocks = { between: vi.fn(async () => ({ byA: false, byB: false })) };
  const conversations = new ConversationsService(
    databases,
    {} as ListingsService,
    blocks as unknown as BlocksService,
    fraud,
    realtime as unknown as RealtimePublisher,
    storage as unknown as StorageService,
    { onMessage: vi.fn(async () => undefined) } as unknown as MessagingNotifier,
  );
  const ocr = { enabled: ocrText !== null, read: vi.fn(async () => ocrText) };
  const photos = new MessagePhotosService(
    conversations,
    storage as unknown as StorageService,
    fraud,
    ocr as unknown as OcrService,
  );
  return { dbs, storage, photos, realtime, ocr };
}

const png = () =>
  sharp({ create: { width: 2400, height: 1200, channels: 3, background: '#3366aa' } })
    .png()
    .toBuffer();

describe('MessagePhotosService', () => {
  it('imzalı yükleme adresi sohbetin önekinde; tür ve boyut denetlenir', async () => {
    const s = await setup();
    const ticket = await s.photos.createUpload(buyer, conversationId, 'image/png', 1000);
    expect(ticket.key.startsWith(prefix)).toBe(true);
    expect(
      (await rejection(s.photos.createUpload(buyer, conversationId, 'image/gif', 10))).key,
    ).toBe('listing.errors.photoTypeInvalid');
    expect(
      (await rejection(s.photos.createUpload(buyer, conversationId, 'image/png', 10 ** 9))).key,
    ).toBe('listing.errors.photoTooLarge');
    const stranger = { ...buyer, userId: id(99), publicId: encodeId('TR', id(99)) };
    expect(
      (await rejection(s.photos.createUpload(stranger, conversationId, 'image/png', 10))).key,
    ).toBe('messaging.errors.conversationNotFound');
  });

  it('fotoğraf işlenir, gizli iki boyut yazılır, yükleme silinir, ileti iki tarafa gider', async () => {
    const s = await setup();
    const key = `${prefix}${id(30)}`;
    s.storage.objects.set(key, { body: await png(), contentType: 'image/png' });
    const view = await s.photos.send(buyer, conversationId, key);
    expect(view).toMatchObject({ kind: 'PHOTO', fromMe: true, warnings: [] });
    expect(view.photo?.thumb).toMatch(/^https:\/\/s3\.test\/messages\/tr\/.+-320\.webp\?sig$/);
    expect(view.photo?.full).toMatch(/-1600\.webp\?sig$/);
    expect(s.storage.objects.has(key)).toBe(false);
    const files = [...s.storage.objects.keys()];
    expect(files).toHaveLength(2);
    expect(files.every((k) => k.startsWith('messages/tr/'))).toBe(true);
    const full = await sharp(
      s.storage.objects.get(files.find((k) => k.endsWith('-1600.webp'))!)!.body,
    ).metadata();
    expect(full).toMatchObject({ format: 'webp', width: 1600 });
    expect(s.dbs.TR.conversation.rows[0]).toMatchObject({ lastKind: 'PHOTO', lastPreview: '' });
    expect(s.realtime.toUser).toHaveBeenCalledTimes(2);
  });

  it('fotoğraftaki IBAN (OCR) uyarı ve ihlal sayılır', async () => {
    const s = await setup('IBAN TR33 0006 1005 1978 6457 8413 26');
    const key = `${prefix}${id(31)}`;
    s.storage.objects.set(key, { body: await png(), contentType: 'image/png' });
    const view = await s.photos.send(buyer, conversationId, key);
    expect(view.warnings).toEqual(['iban']);
    expect(s.dbs.TR.messagingStrike.rows).toHaveLength(1);
  });

  it('fotoğraftaki doğrulanmış sahte alan adı (OCR) iletiyi engeller; dosya saklanmaz', async () => {
    const s = await setup('Ödeme: argus-odeme.com/kart');
    await s.dbs.TR.phishingDomain.create({
      data: { domain: 'argus-odeme.com', status: 'CONFIRMED' } as never,
    });
    const key = `${prefix}${id(31)}`;
    s.storage.objects.set(key, { body: await png(), contentType: 'image/png' });
    const error = await rejection(s.photos.send(buyer, conversationId, key));
    expect(error.key).toBe('messaging.errors.phishingLink');
    expect(s.storage.objects.size).toBe(0);
    expect(s.dbs.TR.message.rows).toHaveLength(0);
    expect(s.dbs.TR.messagingStrike.rows[0]).toMatchObject({ kinds: ['phishingDomain'] });
  });

  it('yabancı anahtar, eksik dosya ve okunamayan görsel reddedilir', async () => {
    const s = await setup();
    expect((await rejection(s.photos.send(buyer, conversationId, 'uploads/x'))).key).toBe(
      'listing.errors.photoMissing',
    );
    expect((await rejection(s.photos.send(buyer, conversationId, `${prefix}${id(32)}`))).key).toBe(
      'listing.errors.photoMissing',
    );
    const key = `${prefix}${id(33)}`;
    s.storage.objects.set(key, { body: new Uint8Array([1, 2, 3]), contentType: 'image/png' });
    expect((await rejection(s.photos.send(buyer, conversationId, key))).key).toBe(
      'messaging.errors.photoInvalid',
    );
    expect(s.storage.objects.has(key)).toBe(false);
  });
});
