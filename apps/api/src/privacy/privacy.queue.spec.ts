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
    constructor(...args: unknown[]) {
      void args;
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
    upsertJobScheduler = vi.fn(async () => ({}));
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
    ) {
      created.workers.push(this);
    }
    on(event: string, handler: (...args: unknown[]) => void) {
      this.handlers[event] = handler;
      return this;
    }
  },
}));

const { PrivacyQueue } = await import('./privacy.queue.js');

type FakeQueue = {
  add: ReturnType<typeof vi.fn>;
  upsertJobScheduler: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
};
type FakeWorker = {
  processor: (job: { name: string; data: unknown }) => Promise<unknown>;
  handlers: Record<string, (...args: unknown[]) => void>;
  close: ReturnType<typeof vi.fn>;
};
type FakeRedis = { handlers: Record<string, (e: Error) => void>; quit: ReturnType<typeof vi.fn> };

function setup(workerEnabled: boolean) {
  created.queues.length = 0;
  created.workers.length = 0;
  created.redis.length = 0;
  const jobs = {
    processExport: vi.fn(async () => undefined),
    sweep: vi.fn(async () => ({ anonymized: 0, expiredExports: 0 })),
    markExportFailed: vi.fn(async () => undefined),
  };
  const env = testEnv({ JOBS_WORKER_ENABLED: String(workerEnabled) });
  return { queue: new PrivacyQueue(env, jobs as never), jobs };
}

describe('PrivacyQueue', () => {
  it('worker kapalıyken açılışta bağlanmaz; ilk işte kuyruk oluşur, iş kimliği talepten', async () => {
    const { queue } = setup(false);
    await queue.onApplicationBootstrap();
    expect(created.queues).toHaveLength(0);
    await queue.enqueueExport('TR', 'r1');
    await queue.enqueueExport('TR', 'r2');
    expect(created.queues).toHaveLength(1);
    const q = created.queues[0] as FakeQueue;
    expect(q.add).toHaveBeenCalledWith(
      'export',
      { market: 'TR', requestId: 'r1' },
      { jobId: 'export-TR-r1' },
    );
    await queue.onModuleDestroy();
    expect(q.close).toHaveBeenCalled();
    expect((created.redis[0] as FakeRedis).quit).toHaveBeenCalled();
  });

  it('worker açıkken işleri dağıtır ve periyodik taramayı kurar', async () => {
    const { queue, jobs } = setup(true);
    await queue.onApplicationBootstrap();
    const worker = created.workers[0] as FakeWorker;
    const q = created.queues[0] as FakeQueue;
    expect(q.upsertJobScheduler).toHaveBeenCalledWith(
      'privacy-sweep',
      { every: 3_600_000 },
      { name: 'sweep' },
    );

    await worker.processor({ name: 'export', data: { market: 'BG', requestId: 'r' } });
    expect(jobs.processExport).toHaveBeenCalledWith('BG', 'r');
    await worker.processor({ name: 'sweep', data: {} });
    expect(jobs.sweep).toHaveBeenCalled();
    await expect(worker.processor({ name: 'nope', data: {} })).rejects.toThrow('Bilinmeyen iş');

    // Son denemede başarısız dışa aktarma FAILED işaretlenir; önceki denemelerde işaretlenmez.
    const data = { market: 'TR', requestId: 'r9' };
    worker.handlers.failed!({ name: 'export', attemptsMade: 1, data }, new Error('x'));
    expect(jobs.markExportFailed).not.toHaveBeenCalled();
    worker.handlers.failed!({ name: 'export', attemptsMade: 3, data }, new Error('x'));
    expect(jobs.markExportFailed).toHaveBeenCalledWith('TR', 'r9');
    worker.handlers.failed!(undefined, new Error('x'));
    worker.handlers.error!(new Error('boom'));
    (created.redis[0] as FakeRedis).handlers.error!(new Error('down'));

    await queue.onModuleDestroy();
    expect(worker.close).toHaveBeenCalled();
  });
});
