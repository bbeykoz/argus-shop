import { describe, expect, it, vi } from 'vitest';
import type { Env } from '../config/env.js';
import type { SupportDeskService } from './support-desk.service.js';
import { SupportQueue } from './support.queue.js';

describe('SupportQueue', () => {
  const desk = { autoClose: vi.fn(async () => 2) };
  const queue = new SupportQueue(
    { JOBS_WORKER_ENABLED: false } as Env,
    desk as unknown as SupportDeskService,
  );

  it('otomatik kapanma işini marketle çalıştırır', async () => {
    const now = new Date('2027-02-10T10:00:00Z');
    await expect(queue.handle({ name: 'autoClose', data: { market: 'BG' } }, now)).resolves.toBe(2);
    expect(desk.autoClose).toHaveBeenCalledWith('BG', now);
  });

  it('bilinmeyen iş reddedilir; worker kapalıysa planlama yapılmaz', async () => {
    await expect(queue.handle({ name: 'x', data: {} })).rejects.toThrow('Bilinmeyen iş');
    await queue.onApplicationBootstrap();
    await queue.onModuleDestroy();
  });
});
