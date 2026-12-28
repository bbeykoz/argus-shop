import { testEnv } from '../test-env.js';
import { NewsletterQueue } from './newsletter.queue.js';

it('yalnızca bilinen işi ve marketi çalıştırır; işçi kapalıysa kuyruk kurulmaz', async () => {
  const newsletter = { run: vi.fn(async () => 3) };
  const queue = new NewsletterQueue(testEnv({ JOBS_WORKER_ENABLED: 'false' }), newsletter as never);
  await queue.onApplicationBootstrap();
  expect(await queue.handle({ name: 'issue', data: { market: 'BG' } })).toBe(3);
  expect(newsletter.run).toHaveBeenCalledWith('BG');
  await expect(queue.handle({ name: 'x', data: { market: 'TR' } })).rejects.toThrow(
    'Bilinmeyen iş',
  );
  await expect(queue.handle({ name: 'issue', data: { market: 'DE' as 'TR' } })).rejects.toThrow(
    'Bilinmeyen iş',
  );
  await queue.onModuleDestroy();
});
