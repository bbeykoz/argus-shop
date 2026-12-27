import { testEnv } from '../test-env.js';

const created = vi.hoisted(() => ({
  queues: [] as Record<string, ReturnType<typeof vi.fn>>[],
  workers: [] as FakeWorker[],
  redis: [] as { fail: (error: Error) => void }[],
}));

interface FakeWorker {
  processor: (job: { name: string; data: unknown }) => Promise<unknown>;
  handlers: Record<string, (...args: unknown[]) => void>;
  opts: { concurrency: number };
}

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
    add = vi.fn(async () => ({}));
    upsertJobScheduler = vi.fn(async () => ({}));
    close = vi.fn(async () => undefined);
    constructor() {
      created.queues.push(this as never);
    }
  },
  Worker: class {
    handlers: FakeWorker['handlers'] = {};
    close = vi.fn(async () => undefined);
    constructor(
      _name: string,
      readonly processor: FakeWorker['processor'],
      readonly opts: FakeWorker['opts'],
    ) {
      created.workers.push(this);
    }
    on(event: string, handler: (...args: unknown[]) => void) {
      this.handlers[event] = handler;
      return this;
    }
  },
}));

const { VideoQueue } = await import('./video.queue.js');

function setup(workerEnabled: boolean) {
  created.queues.length = 0;
  created.workers.length = 0;
  created.redis.length = 0;
  const processor = {
    process: vi.fn(async () => 'review'),
    markFailed: vi.fn(async () => undefined),
  };
  const findMany = vi.fn(async () => [{ id: 'v1' }]);
  const queue = new VideoQueue(
    testEnv({ JOBS_WORKER_ENABLED: String(workerEnabled) }),
    { db: () => ({ listingVideo: { findMany } }) } as never,
    processor as never,
  );
  return { queue, processor, findMany };
}

describe('VideoQueue', () => {
  it('işçi kapalıyken yalnızca kuyruğa ekler; iş kimliği videodan', async () => {
    const { queue } = setup(false);
    await queue.onApplicationBootstrap();
    expect(created.workers).toHaveLength(0);
    await queue.enqueue('BG', 'v1');
    expect(created.queues[0]!.add).toHaveBeenCalledWith(
      'process',
      { market: 'BG', videoId: 'v1' },
      { jobId: 'video-BG-v1' },
    );
    await queue.onModuleDestroy();
    expect(created.queues[0]!.close).toHaveBeenCalled();
  });

  it('aynı anda tek video; son denemede FAILED işaretler', async () => {
    const { queue, processor } = setup(true);
    await queue.onApplicationBootstrap();
    const worker = created.workers[0]!;
    expect(worker.opts.concurrency).toBe(1);
    await expect(
      worker.processor({ name: 'process', data: { market: 'TR', videoId: 'v' } }),
    ).resolves.toBe('review');
    expect(processor.process).toHaveBeenCalledWith('TR', 'v');
    await expect(worker.processor({ name: 'nope', data: {} })).rejects.toThrow('Bilinmeyen iş');

    const job = { name: 'process', data: { market: 'TR', videoId: 'v9' } };
    worker.handlers.failed!({ ...job, attemptsMade: 1 }, new Error('x'));
    worker.handlers.failed!({ name: 'requeue', attemptsMade: 2, data: {} }, new Error('x'));
    worker.handlers.failed!(undefined, new Error('x'));
    expect(processor.markFailed).not.toHaveBeenCalled();
    worker.handlers.failed!({ ...job, attemptsMade: 2 }, new Error('x'));
    expect(processor.markFailed).toHaveBeenCalledWith('TR', 'v9');
    worker.handlers.error!(new Error('boom'));
    created.redis[0]!.fail(new Error('down'));
    await queue.onModuleDestroy();
  });

  it('takılan videolar iki markette de yeniden kuyruğa girer', async () => {
    const { queue, findMany } = setup(false);
    const now = new Date('2027-03-30T12:00:00Z');
    await expect(queue.requeueStuck(now)).resolves.toBe(2);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: 'PROCESSING', updatedAt: { lt: new Date('2027-03-30T11:30:00Z') } },
      }),
    );
    expect(created.queues[0]!.add).toHaveBeenCalledTimes(2);
    await expect(queue.handle({ name: 'requeue', data: {} })).resolves.toBe(2);
  });
});
