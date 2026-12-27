import { expect, it } from 'vitest';
import { sortQueues } from './work-queues';

it('işi çok olan önce, boşlar gelen sırayla; menüde olmayan kuyruk atlanır', () => {
  const queues = [
    { key: 'reports', count: 0 },
    { key: 'support', count: 3 },
    { key: 'unknown', count: 9 },
    { key: 'moderation', count: 12 },
    { key: 'risk', count: 0 },
  ];
  expect(sortQueues(queues as never)).toEqual([
    { key: 'moderation', count: 12, path: '/moderation' },
    { key: 'support', count: 3, path: '/support' },
    { key: 'reports', count: 0, path: '/reports' },
    { key: 'risk', count: 0, path: '/risk' },
  ]);
});
