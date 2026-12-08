import { testEnv } from '../test-env.js';
import type { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import type { MailService } from '../mail/mail.service.js';
import { PriceDropQueue } from './price-drops.queue.js';
import { PriceDropService, type PriceDropRow } from './price-drops.service.js';

const LISTING = '0193a5b2-7c1e-7f00-8a00-000000000001';

function setup(rows: PriceDropRow[]) {
  const db = {
    $queryRaw: vi.fn(async () => rows),
    $transaction: vi.fn(async (ops: unknown[]) => ops),
    favorite: { update: vi.fn((args: unknown) => args) },
    user: {
      findMany: vi.fn(async () => [
        { id: 'u1', locale: 'bg', emailEnc: 'enc:ivan@x.bg', profile: { displayName: 'Иван' } },
        { id: 'u2', locale: 'en', emailEnc: 'enc:ann@x.bg', profile: null },
      ]),
    },
  };
  const mail = { sendInBackground: vi.fn() };
  const service = new PriceDropService(
    testEnv(),
    { db: () => db } as unknown as DatabaseRouter,
    { decrypt: (_m: unknown, value: string) => value.slice(4) } as unknown as PiiCrypto,
    mail as unknown as MailService,
  );
  return { db, mail, service };
}

const drop = (userId: string, favoriteId: string, title: string): PriceDropRow => ({
  favoriteId,
  userId,
  listingId: LISTING,
  title,
  currency: 'EUR',
  was: 25_000n,
  now: 20_000n,
});

describe('PriceDropService', () => {
  it('kullanıcı başına tek e-posta; bildirilen fiyat önce kaydedilir', async () => {
    const { db, mail, service } = setup([
      drop('u1', 'f1', 'Колело'),
      drop('u1', 'f2', 'Каска'),
      drop('u2', 'f3', 'Helmet'),
    ]);
    expect(await service.digest('BG')).toBe(2);
    expect(db.favorite.update).toHaveBeenCalledWith({
      where: { id: 'f1' },
      data: { notifiedPriceMinor: 20_000n },
    });
    expect(db.$transaction).toHaveBeenCalledTimes(2);
    const [first, second] = mail.sendInBackground.mock.calls.map(
      (c) => (c as unknown as [{ to: string; text: string }])[0],
    );
    expect(first!.to).toBe('ivan@x.bg');
    expect(first!.text).toContain('2 обяви от любимите ви поевтиняха');
    expect(first!.text).toMatch(/Колело: 250,00\s€ → 200,00\s€/);
    expect(first!.text).toContain(`/bg/obyava/kolelo-${LISTING}`);
    expect(first!.text).toContain('/bg/profil/lyubimi');
    expect(second!.text).toContain('One listing in your favorites dropped in price');
  });

  it('düşüş yoksa kullanıcı sorgusu yapılmaz', async () => {
    const { db, mail, service } = setup([]);
    expect(await service.digest('TR')).toBe(0);
    expect(db.user.findMany).not.toHaveBeenCalled();
    expect(mail.sendInBackground).not.toHaveBeenCalled();
  });
});

describe('PriceDropQueue', () => {
  it('yalnızca bilinen işi ve marketi çalıştırır; işçi kapalıysa kuyruk kurulmaz', async () => {
    const drops = { digest: vi.fn(async () => 3) };
    const queue = new PriceDropQueue(
      testEnv({ JOBS_WORKER_ENABLED: 'false' }),
      drops as unknown as PriceDropService,
    );
    await queue.onApplicationBootstrap();
    expect(await queue.handle({ name: 'digest', data: { market: 'BG' } })).toBe(3);
    expect(drops.digest).toHaveBeenCalledWith('BG');
    await expect(queue.handle({ name: 'x', data: { market: 'BG' } })).rejects.toThrow(
      'Bilinmeyen iş',
    );
    await expect(queue.handle({ name: 'digest', data: { market: 'DE' as 'BG' } })).rejects.toThrow(
      'Bilinmeyen iş',
    );
    await queue.onModuleDestroy();
  });
});
