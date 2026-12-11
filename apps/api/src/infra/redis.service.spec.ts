const { instances } = vi.hoisted(() => ({ instances: [] as FakeRedis[] }));

class FakeRedis {
  status = 'wait';
  pingReply = 'PONG';
  readonly on = vi.fn();
  readonly connect = vi.fn(async () => {
    this.status = 'ready';
  });
  readonly ping = vi.fn(async () => this.pingReply);
  readonly quit = vi.fn(async () => {
    this.status = 'end';
    return 'OK';
  });
  constructor(
    readonly url: string,
    readonly options: object,
  ) {
    instances.push(this);
  }
}

vi.mock('ioredis', () => ({ Redis: FakeRedis }));

const { RedisService } = await import('./redis.service.js');
const { testEnv } = await import('../test-env.js');

describe('RedisService', () => {
  beforeEach(() => {
    instances.length = 0;
  });

  it('tembel bağlanır ve hata olaylarını yutar', () => {
    new RedisService(testEnv());
    const fake = instances[0]!;
    expect(fake.url).toBe('redis://localhost:6379');
    expect(fake.options).toMatchObject({ lazyConnect: true, enableOfflineQueue: false });
    expect(fake.on).toHaveBeenCalledWith('error', expect.any(Function));
  });

  it('ping ilk çağrıda bağlanır, sonra yeniden bağlanmaz', async () => {
    const service = new RedisService(testEnv());
    await service.ping();
    await service.ping();
    expect(instances[0]!.connect).toHaveBeenCalledOnce();
  });

  it('eşzamanlı ready çağrıları tek bağlantı açar', async () => {
    const service = new RedisService(testEnv());
    const [a, b] = await Promise.all([service.ready(), service.ready()]);
    expect(a).toBe(b);
    expect(instances[0]!.connect).toHaveBeenCalledOnce();
  });

  it('bağlantı sürerken gelen çağrı bağlantının bitmesini bekler', async () => {
    const service = new RedisService(testEnv());
    const fake = instances[0]!;
    let finish!: () => void;
    fake.connect.mockImplementationOnce(() => {
      fake.status = 'connecting';
      return new Promise<void>((resolve) => {
        finish = () => {
          fake.status = 'ready';
          resolve();
        };
      });
    });
    const first = service.ready();
    let secondDone = false;
    const second = service.ready().then((client) => {
      secondDone = true;
      return client;
    });
    await Promise.resolve();
    expect(secondDone).toBe(false);
    finish();
    await Promise.all([first, second]);
    expect(fake.status).toBe('ready');
    expect(fake.connect).toHaveBeenCalledOnce();
  });

  it('beklenmeyen yanıtta hata verir', async () => {
    const service = new RedisService(testEnv());
    instances[0]!.pingReply = 'NOPE';
    await expect(service.ping()).rejects.toThrow(/NOPE/);
  });

  it('yalnızca açık bağlantıyı kapatır', async () => {
    const service = new RedisService(testEnv());
    await service.onModuleDestroy();
    expect(instances[0]!.quit).not.toHaveBeenCalled();
    await service.ping();
    await service.onModuleDestroy();
    expect(instances[0]!.quit).toHaveBeenCalledOnce();
  });
});
