import type { Database } from '../infra/database-router.js';
import { demoViews, writeDemoViews } from './demo-views.js';

const NOW = new Date('2026-12-28T12:00:00Z');
const listing = (id: string, day: string) => ({ id, publishedAt: new Date(`${day}T08:00:00Z`) });

describe('demoViews', () => {
  it('yayın gününden düne kadar; bugün yazılmaz, ilk günler daha çok görülür', () => {
    const rows = demoViews([listing('a', '2026-12-08')], NOW);
    expect(rows).toHaveLength(20);
    expect(rows[0]!.day.toISOString()).toBe('2026-12-08T00:00:00.000Z');
    expect(rows.at(-1)!.day.toISOString()).toBe('2026-12-27T00:00:00.000Z');
    const sum = (part: typeof rows) => part.reduce((total, row) => total + row.views, 0);
    expect(sum(rows.slice(0, 7))).toBeGreaterThan(sum(rows.slice(-7)));
    expect(rows).toEqual(demoViews([listing('a', '2026-12-08')], NOW));
  });

  it('eski ilanda en uzun dönemle sınırlı; bugün yayımlananın kaydı yoktur', () => {
    const rows = demoViews([listing('a', '2025-01-01'), listing('b', '2026-12-28')], NOW);
    expect(rows.length).toBeLessThanOrEqual(90);
    expect(rows.some((row) => row.listingId === 'b')).toBe(false);
  });
});

describe('writeDemoViews', () => {
  it('var olan günün üstüne yazmaz; eklenen sayısını döner', async () => {
    const createMany = vi.fn().mockResolvedValue({ count: 3 });
    const db = { listingViewDay: { createMany } } as unknown as Pick<Database, 'listingViewDay'>;
    const rows = demoViews([listing('a', '2026-12-20')], NOW);
    await expect(writeDemoViews(db, rows)).resolves.toBe(3);
    expect(createMany).toHaveBeenCalledWith({ data: rows, skipDuplicates: true });
  });
});
