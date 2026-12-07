import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { testEnv } from '../test-env.js';
import { AuditService } from './audit.service.js';

const pii = new PiiCrypto(testEnv());

describe('AuditService', () => {
  it('ham IP yerine marketin anahtarıyla özet yazar', async () => {
    const create = vi.fn(async () => ({}));
    await new AuditService(pii).record({ auditLog: { create } } as never, 'BG', {
      action: 'auth.login',
      actorId: 'u1',
      targetId: 'u1',
      meta: { ip: '198.51.100.1', userAgent: 'ua' },
      metadata: { sessions: 2 },
    });
    expect(create).toHaveBeenCalledWith({
      data: {
        action: 'auth.login',
        actorId: 'u1',
        targetId: 'u1',
        ipHash: pii.hash('BG', 'ip', '198.51.100.1'),
        userAgent: 'ua',
        metadata: { sessions: 2 },
      },
    });
  });

  it('isteğe bağlı alanlar boşsa null yazar', async () => {
    const create = vi.fn(async () => ({}));
    await new AuditService(pii).record({ auditLog: { create } } as never, 'TR', {
      action: 'auth.logout',
    });
    expect(create).toHaveBeenCalledWith({
      data: { action: 'auth.logout', actorId: null, targetId: null, ipHash: null, userAgent: null },
    });
  });
});
