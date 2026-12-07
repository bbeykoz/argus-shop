import { AppException } from '../common/app.exception.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { testEnv } from '../test-env.js';
import { LoginGuardService } from './login-guard.service.js';

function setup() {
  const client = {
    ttl: vi.fn(async () => -2),
    eval: vi.fn(async () => 0),
    del: vi.fn(async () => 1),
  };
  const redis = { ready: vi.fn(async () => client) };
  const env = testEnv();
  const guard = new LoginGuardService(redis as never, new PiiCrypto(env), env);
  return { guard, client, redis };
}

describe('LoginGuardService', () => {
  it('kilit yoksa geçirir', async () => {
    const { guard, client } = setup();
    await expect(guard.assertAllowed('A@x.com', '1.2.3.4')).resolves.toBeUndefined();
    const [accountKey, ipKey] = client.ttl.mock.calls.map((c) => (c as unknown[])[0]);
    expect(accountKey).toMatch(/^login:lock:acct:[\w-]{43}$/);
    expect(ipKey).toMatch(/^login:lock:ip:[\w-]{43}$/);
    // E-posta büyük/küçük harf ve boşluktan bağımsız aynı anahtar.
    await guard.assertAllowed(' a@X.com ', '1.2.3.4');
    expect((client.ttl.mock.calls[2] as unknown[])[0]).toBe(accountKey);
  });

  it('kilitliyse kalan süreyle 429 fırlatır', async () => {
    const { guard, client } = setup();
    client.ttl.mockResolvedValueOnce(-2).mockResolvedValueOnce(125);
    const error = await guard.assertAllowed('a@x.com', '1.2.3.4').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppException);
    expect((error as AppException).getStatus()).toBe(429);
    expect((error as AppException).details).toEqual({
      values: { minutes: 3 },
      headers: { 'Retry-After': '125' },
    });
  });

  it('hatalı denemeyi hesap ve IP için sayar; kilitlenmeyi bildirir', async () => {
    const { guard, client } = setup();
    await expect(guard.recordFailure('a@x.com', '1.2.3.4')).resolves.toBe(false);
    expect(client.eval).toHaveBeenCalledTimes(2);
    expect(client.eval.mock.calls[0]).toEqual([
      expect.stringContaining('INCR'),
      2,
      expect.stringMatching(/^login:fail:acct:/),
      expect.stringMatching(/^login:lock:acct:/),
      900,
      5,
    ]);
    expect((client.eval.mock.calls[1] as unknown[])[5]).toBe(30);
    client.eval.mockResolvedValueOnce(1);
    await expect(guard.recordFailure('a@x.com', '1.2.3.4')).resolves.toBe(true);
  });

  it('başarıda yalnızca hesap sayacını, sıfırlamada kilidi de siler', async () => {
    const { guard, client } = setup();
    await guard.recordSuccess('a@x.com', '1.2.3.4');
    expect(client.del).toHaveBeenLastCalledWith(expect.stringMatching(/^login:fail:acct:/));
    await guard.clearAccount('a@x.com', '1.2.3.4');
    expect(client.del).toHaveBeenLastCalledWith(
      expect.stringMatching(/^login:fail:acct:/),
      expect.stringMatching(/^login:lock:acct:/),
    );
  });

  it('Redis yoksa denetim ve sayaç 503 ile kapalı başarısız olur, sıfırlama sessiz kalır', async () => {
    const { guard, redis } = setup();
    redis.ready.mockRejectedValue(new Error('ECONNREFUSED'));
    for (const call of [
      guard.assertAllowed('a@x.com', 'ip'),
      guard.recordFailure('a@x.com', 'ip'),
    ]) {
      const error = await call.catch((e: unknown) => e);
      expect((error as AppException).getStatus()).toBe(503);
    }
    await expect(guard.recordSuccess('a@x.com', 'ip')).resolves.toBeUndefined();
    await expect(guard.clearAccount('a@x.com', 'ip')).resolves.toBeUndefined();
  });
});
