import { describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../auth/auth.types.js';
import { WorkQueuesService } from './work-queues.service.js';

const auth = { userId: 'u1', market: 'BG' } as AuthUser;

function setup(staffRoles: readonly string[]) {
  const count = vi.fn(async () => 2);
  const table = { count };
  const home = { user: { findUnique: vi.fn(async () => ({ staffRoles })) } };
  const target = {
    listing: table,
    listingVideo: table,
    listingReport: { groupBy: vi.fn(async () => [{ listingId: 'a' }, { listingId: 'b' }]) },
    messageReport: table,
    review: table,
    listingQuestion: table,
    buyRequest: table,
    penaltyAppeal: table,
    dsaNotice: table,
    supportTicket: table,
    order: table,
    dispute: table,
    phishingDomain: table,
    businessProfile: table,
    withdrawal: table,
    paymentCommand: table,
    reconciliationIssue: table,
  };
  const db = vi.fn((market: string) => (market === 'BG' ? home : target));
  return { service: new WorkQueuesService({ db } as never), count };
}

const keys = async (roles: readonly string[]) =>
  (await setup(roles).service.counts('TR', auth)).items.map((item) => item.key);

describe('WorkQueuesService.counts', () => {
  it('rol kendi marketinden okunur, sayılar seçili marketten gelir', async () => {
    const { service } = setup(['FINANCE']);
    expect(await service.counts('TR', auth)).toEqual({
      items: [
        { key: 'withdrawals', count: 2 },
        { key: 'paymentCommands', count: 2 },
        { key: 'reconciliation', count: 2 },
      ],
    });
  });

  it('birden çok rol birleşir, ADMIN hepsini görür, katalog yöneticisinin kuyruğu yoktur', async () => {
    expect(await keys(['SUPPORT', 'ARBITER'])).toEqual(['support', 'mediation', 'disputes']);
    expect(await keys(['ADMIN'])).toHaveLength(17);
    expect(await keys(['CATALOG_ADMIN'])).toEqual([]);
  });

  it('görmediği kuyruk sayılmaz', async () => {
    const { service, count } = setup(['CATALOG_ADMIN']);
    await service.counts('TR', auth);
    expect(count).not.toHaveBeenCalled();
  });
});
