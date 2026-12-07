import { RedisThrottlerStorage } from './redis-throttler.storage.js';

function setup(evalResult: unknown) {
  const client = { eval: vi.fn(async () => evalResult) };
  const redis = { ready: vi.fn(async () => client) };
  return { storage: new RedisThrottlerStorage(redis as never), client, redis };
}

describe('RedisThrottlerStorage', () => {
  it('sayaç ve blok anahtarlarıyla betiği çalıştırır, süreleri saniyeye çevirir', async () => {
    const { storage, client } = setup([3, 59_001, 0, 0]);
    await expect(storage.increment('k', 60_000, 10, 60_000, 'default')).resolves.toEqual({
      totalHits: 3,
      timeToExpire: 60,
      isBlocked: false,
      timeToBlockExpire: 0,
    });
    expect(client.eval).toHaveBeenCalledWith(
      expect.stringContaining('INCR'),
      2,
      'thr:default:k:hits',
      'thr:default:k:block',
      60_000,
      10,
      60_000,
    );
  });

  it('blok durumunu döner', async () => {
    const { storage } = setup([11, 1_500, 1, 1_500]);
    await expect(storage.increment('k', 60_000, 10, 60_000, 'auth')).resolves.toMatchObject({
      isBlocked: true,
      timeToBlockExpire: 2,
    });
  });

  it('Redis yoksa isteği geçirir', async () => {
    const { storage, redis } = setup(undefined);
    redis.ready.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    await expect(storage.increment('k', 1, 1, 1, 'default')).resolves.toMatchObject({
      isBlocked: false,
      totalHits: 0,
    });
  });
});
