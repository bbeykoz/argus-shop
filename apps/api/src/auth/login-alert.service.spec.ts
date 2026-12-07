import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { testEnv } from '../test-env.js';
import { LoginAlertService } from './login-alert.service.js';

const env = testEnv();
const pii = new PiiCrypto(env);
const meta = { ip: '203.0.113.9', userAgent: 'Firefox' };

function setup(previous: number, known: number) {
  const count = vi.fn().mockResolvedValueOnce(previous).mockResolvedValueOnce(known);
  return { db: { session: { count } }, count };
}

describe('LoginAlertService', () => {
  const service = new LoginAlertService(pii, env);

  it('ilk girişte uyarmaz', async () => {
    const { db } = setup(0, 0);
    await expect(service.isNewDevice(db as never, 'TR', 'u1', meta)).resolves.toBe(false);
  });

  it('tarayıcı veya ağ biliniyorsa uyarmaz, ikisi de yeniyse uyarır', async () => {
    await expect(service.isNewDevice(setup(3, 1).db as never, 'TR', 'u1', meta)).resolves.toBe(
      false,
    );
    const { db, count } = setup(3, 0);
    await expect(service.isNewDevice(db as never, 'TR', 'u1', meta)).resolves.toBe(true);
    expect(count.mock.calls[1]![0]).toMatchObject({
      where: {
        userId: 'u1',
        OR: [{ userAgent: 'Firefox' }, { ipHash: pii.hash('TR', 'ip', meta.ip) }],
      },
    });
  });
});
