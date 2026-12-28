import { testEnv } from '../test-env.js';

const created = vi.hoisted(() => ({
  queues: [] as { addBulk: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn> }[],
  workers: [] as {
    processor: (job: { name: string; data: unknown }) => Promise<unknown>;
    handlers: Record<string, (...args: unknown[]) => void>;
    opts: { concurrency: number };
  }[],
  redis: [] as { fail: (error: Error) => void }[],
}));

vi.mock('ioredis', () => ({
  Redis: class {
    fail: (error: Error) => void = () => undefined;
    quit = vi.fn(async () => 'OK');
    constructor() {
      created.redis.push(this);
    }
    on(_event: string, handler: (error: Error) => void) {
      this.fail = handler;
      return this;
    }
  },
}));

vi.mock('bullmq', () => ({
  Queue: class {
    addBulk = vi.fn(async (_jobs: unknown[]) => []);
    close = vi.fn(async () => undefined);
    constructor() {
      created.queues.push(this);
    }
  },
  Worker: class {
    handlers: Record<string, (...args: unknown[]) => void> = {};
    close = vi.fn(async () => undefined);
    constructor(
      _name: string,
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

const { EmbeddingQueue } = await import('./embedding.queue.js');

function setup({ worker = true, available = true } = {}) {
  created.queues.length = 0;
  created.workers.length = 0;
  created.redis.length = 0;
  const embeddings = { process: vi.fn(async () => 'stored') };
  const queue = new EmbeddingQueue(
    testEnv({ JOBS_WORKER_ENABLED: String(worker) }),
    { available } as never,
    embeddings as never,
  );
  return { queue, embeddings };
}

describe('EmbeddingQueue', () => {
  it('her fotoğraf için tek iş ekler', async () => {
    const { queue } = setup();
    await queue.request('TR', ['p1', 'p2']);
    await queue.request('BG', ['p3']);
    expect(created.queues).toHaveLength(1);
    expect(created.queues[0]!.addBulk.mock.calls[0]![0]).toMatchObject([
      { data: { market: 'TR', photoId: 'p1' }, opts: { jobId: 'embed-TR-p1' } },
      { data: { market: 'TR', photoId: 'p2' }, opts: { jobId: 'embed-TR-p2' } },
    ]);
    await queue.onModuleDestroy();
    expect(created.queues[0]!.close).toHaveBeenCalled();
  });

  it('model yoksa ya da fotoğraf yoksa kuyruk açılmaz; kuyruk hatası senkronu durdurmaz', async () => {
    const off = setup({ available: false });
    await off.queue.request('TR', ['p1']);
    off.queue.onApplicationBootstrap();
    const { queue } = setup();
    await queue.request('TR', []);
    expect(created.queues).toHaveLength(0);
    expect(created.workers).toHaveLength(0);
    await queue.request('TR', ['p1']);
    created.queues[0]!.addBulk.mockRejectedValueOnce(new Error('kapalı'));
    await expect(queue.request('TR', ['p2'])).resolves.toBeUndefined();
  });

  it('işçi aynı anda tek fotoğraf işler', async () => {
    const { queue, embeddings } = setup();
    queue.onApplicationBootstrap();
    const worker = created.workers[0]!;
    expect(worker.opts.concurrency).toBe(1);
    await expect(
      worker.processor({ name: 'embed', data: { market: 'BG', photoId: 'p' } }),
    ).resolves.toBe('stored');
    expect(embeddings.process).toHaveBeenCalledWith('BG', 'p');
    expect(() => queue.handle({ name: 'x', data: {} })).toThrow('Bilinmeyen iş');
    worker.handlers.failed!(undefined, new Error('a'));
    worker.handlers.error!(new Error('b'));
    created.redis[0]!.fail(new Error('c'));
    await queue.onModuleDestroy();
  });

  it('işçi kapalı süreçte başlamaz', () => {
    setup({ worker: false }).queue.onApplicationBootstrap();
    expect(created.workers).toHaveLength(0);
  });
});
