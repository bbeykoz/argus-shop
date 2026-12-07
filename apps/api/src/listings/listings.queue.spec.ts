import { testEnv } from '../test-env.js';

const created = vi.hoisted(() => ({
  queues: [] as unknown[],
  workers: [] as unknown[],
  redis: [] as unknown[],
}));

vi.mock('ioredis', () => ({
  Redis: class {
    handlers: Record<string, (e: Error) => void> = {};
    quit = vi.fn(async () => 'OK');
    constructor() {
      created.redis.push(this);
    }
    on(event: string, handler: (e: Error) => void) {
      this.handlers[event] = handler;
      return this;
    }
  },
}));

vi.mock('bullmq', () => ({
  Queue: class {
    upsertJobScheduler = vi.fn(async () => ({}));
    close = vi.fn(async () => undefined);
    constructor() {
      created.queues.push(this);
    }
  },
  Worker: class {
    handlers: Record<string, (...args: unknown[]) => void> = {};
    close = vi.fn(async () => undefined);
    constructor(
      readonly name: string,
      readonly processor: (job: { name: string }) => Promise<unknown>,
    ) {
      created.workers.push(this);
    }
    on(event: string, handler: (...args: unknown[]) => void) {
      this.handlers[event] = handler;
      return this;
    }
  },
}));

const { ListingsQueue } = await import('./listings.queue.js');

type FakeQueue = { upsertJobScheduler: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn> };
type FakeWorker = {
  processor: (job: { name: string }) => Promise<unknown>;
  handlers: Record<string, (...args: unknown[]) => void>;
  close: ReturnType<typeof vi.fn>;
};
type FakeRedis = { handlers: Record<string, (e: Error) => void>; quit: ReturnType<typeof vi.fn> };

function setup(workerEnabled: boolean) {
  created.queues.length = 0;
  created.workers.length = 0;
  created.redis.length = 0;
  const listings = { expireDue: vi.fn(async (market: string) => (market === 'TR' ? 3 : 0)) };
  const photos = { requeueStuck: vi.fn(async () => 1) };
  const env = testEnv({ JOBS_WORKER_ENABLED: String(workerEnabled) });
  return { queue: new ListingsQueue(env, listings as never, photos as never), listings, photos };
}

describe('ListingsQueue', () => {
  it('worker kapalıyken hiçbir bağlantı açmaz', async () => {
    const { queue } = setup(false);
    await queue.onApplicationBootstrap();
    await queue.onModuleDestroy();
    expect(created.queues).toHaveLength(0);
    expect(created.redis).toHaveLength(0);
  });

  it('periyodik süre dolumu taramasını kurar ve her marketi tarar', async () => {
    const { queue, listings, photos } = setup(true);
    await queue.onApplicationBootstrap();
    const q = created.queues[0] as FakeQueue;
    const worker = created.workers[0] as FakeWorker;
    expect(q.upsertJobScheduler).toHaveBeenCalledWith(
      'listings-expire',
      { every: 15 * 60_000 },
      { name: 'expire' },
    );
    await expect(worker.processor({ name: 'expire' })).resolves.toEqual({ TR: 3, BG: 0 });
    expect(q.upsertJobScheduler).toHaveBeenCalledWith(
      'listings-photos-requeue',
      { every: 15 * 60_000 },
      { name: 'requeuePhotos' },
    );
    await expect(worker.processor({ name: 'requeuePhotos' })).resolves.toEqual({ TR: 1, BG: 1 });
    expect(photos.requeueStuck).toHaveBeenCalledWith('BG', expect.any(Date));
    await expect(worker.processor({ name: 'nope' })).rejects.toThrow('Bilinmeyen iş');

    // Bir marketin hatası diğerini durdurmaz; iş yine de başarısız sayılır (yeniden denenir).
    listings.expireDue.mockRejectedValueOnce(new Error('tr down'));
    await expect(queue.handle({ name: 'expire' })).rejects.toThrow('TR: tr down');
    expect(listings.expireDue).toHaveBeenLastCalledWith('BG', expect.any(Date));

    worker.handlers.failed!({ name: 'expire' }, new Error('x'));
    worker.handlers.failed!(undefined, new Error('x'));
    worker.handlers.error!(new Error('boom'));
    (created.redis[0] as FakeRedis).handlers.error!(new Error('down'));
    await queue.onModuleDestroy();
    expect(worker.close).toHaveBeenCalled();
    expect(q.close).toHaveBeenCalled();
    expect((created.redis[1] as FakeRedis).quit).toHaveBeenCalled();
  });
});
