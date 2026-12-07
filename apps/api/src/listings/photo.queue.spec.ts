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
    add = vi.fn(async () => ({}));
    close = vi.fn(async () => undefined);
    constructor(
      readonly name: string,
      readonly opts: unknown,
    ) {
      created.queues.push(this);
    }
  },
  Worker: class {
    handlers: Record<string, (...args: unknown[]) => void> = {};
    close = vi.fn(async () => undefined);
    constructor(
      readonly name: string,
      readonly processor: (job: { name: string; data: unknown }) => Promise<unknown>,
      readonly opts: { concurrency: number },
    ) {
      created.workers.push(this);
    }
    on(event: string, handler: (...args: unknown[]) => void) {
      this.handlers[event] = handler;
      return this;
    }
  },
}));

const { PhotoQueue } = await import('./photo.queue.js');

type FakeQueue = { add: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn> };
type FakeWorker = {
  processor: (job: { name: string; data: unknown }) => Promise<unknown>;
  handlers: Record<string, (...args: unknown[]) => void>;
  close: ReturnType<typeof vi.fn>;
  opts: { concurrency: number };
};
type FakeRedis = { handlers: Record<string, (e: Error) => void> };

function setup(workerEnabled: boolean) {
  created.queues.length = 0;
  created.workers.length = 0;
  created.redis.length = 0;
  const processor = {
    process: vi.fn(async () => 'ready'),
    markFailed: vi.fn(async () => undefined),
  };
  const env = testEnv({
    JOBS_WORKER_ENABLED: String(workerEnabled),
    PHOTO_WORKER_CONCURRENCY: '3',
  });
  return { queue: new PhotoQueue(env, processor as never), processor };
}

describe('PhotoQueue', () => {
  it('worker kapalıyken yalnızca kuyruğa ekler; iş kimliği fotoğraftan', async () => {
    const { queue } = setup(false);
    queue.onApplicationBootstrap();
    expect(created.workers).toHaveLength(0);
    await queue.enqueue('BG', 'p1');
    const q = created.queues[0] as FakeQueue;
    expect(q.add).toHaveBeenCalledWith(
      'process',
      { market: 'BG', photoId: 'p1' },
      { jobId: 'photo-BG-p1' },
    );
    await queue.onModuleDestroy();
    expect(q.close).toHaveBeenCalled();
  });

  it('işçi eşzamanlılıkla çalışır; son denemede FAILED işaretler', async () => {
    const { queue, processor } = setup(true);
    queue.onApplicationBootstrap();
    const worker = created.workers[0] as FakeWorker;
    expect(worker.opts.concurrency).toBe(3);
    await expect(
      worker.processor({ name: 'process', data: { market: 'TR', photoId: 'p' } }),
    ).resolves.toBe('ready');
    expect(processor.process).toHaveBeenCalledWith('TR', 'p');
    await expect(worker.processor({ name: 'nope', data: {} })).rejects.toThrow('Bilinmeyen iş');

    const data = { market: 'TR', photoId: 'p9' };
    worker.handlers.failed!({ attemptsMade: 1, data }, new Error('x'));
    expect(processor.markFailed).not.toHaveBeenCalled();
    worker.handlers.failed!({ attemptsMade: 3, data }, new Error('x'));
    expect(processor.markFailed).toHaveBeenCalledWith('TR', 'p9');
    worker.handlers.failed!(undefined, new Error('x'));
    worker.handlers.error!(new Error('boom'));
    (created.redis[0] as FakeRedis).handlers.error!(new Error('down'));
    await queue.onModuleDestroy();
    expect(worker.close).toHaveBeenCalled();
  });
});
