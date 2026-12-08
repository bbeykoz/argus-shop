import { testEnv } from '../test-env.js';
import { SessionRevocationService } from './session-revocation.service.js';

function setup() {
  const pipeline = { set: vi.fn(), exec: vi.fn(async () => []) };
  const client = { pipeline: vi.fn(() => pipeline), exists: vi.fn(async () => 0) };
  const redis = { ready: vi.fn(async () => client) };
  const realtime = { disconnectSessions: vi.fn() };
  return {
    service: new SessionRevocationService(redis as never, testEnv(), realtime as never),
    pipeline,
    client,
    redis,
    realtime,
  };
}

describe('SessionRevocationService', () => {
  it('iptal edilen oturumları erişim tokenı ömrü kadar işaretler', async () => {
    const { service, pipeline, client, realtime } = setup();
    await service.revoke(['s1', 's2']);
    expect(realtime.disconnectSessions).toHaveBeenCalledWith(['s1', 's2']);
    expect(pipeline.set).toHaveBeenCalledWith('sess:revoked:s1', '1', 'EX', 900);
    expect(pipeline.set).toHaveBeenCalledWith('sess:revoked:s2', '1', 'EX', 900);
    await service.revoke([]);
    expect(client.pipeline).toHaveBeenCalledOnce();
  });

  it('iptal durumunu okur', async () => {
    const { service, client } = setup();
    await expect(service.isRevoked('s1')).resolves.toBe(false);
    client.exists.mockResolvedValueOnce(1);
    await expect(service.isRevoked('s1')).resolves.toBe(true);
    expect(client.exists).toHaveBeenLastCalledWith('sess:revoked:s1');
  });

  it('Redis yoksa açık başarısız olur', async () => {
    const { service, redis } = setup();
    redis.ready.mockRejectedValue(new Error('down'));
    await expect(service.revoke(['s1'])).resolves.toBeUndefined();
    await expect(service.isRevoked('s1')).resolves.toBe(false);
  });
});
