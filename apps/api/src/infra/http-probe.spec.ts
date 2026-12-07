import { probeHttp, withTimeout } from './http-probe.js';

describe('probeHttp', () => {
  it('2xx yanıtta başarılı', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response('ok', { status: 200 }));
    await expect(probeHttp('http://x.test/health', 100, fetchImpl)).resolves.toBeUndefined();
    expect(fetchImpl).toHaveBeenCalledWith(
      'http://x.test/health',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it('2xx olmayan yanıtta hata', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response('', { status: 503 }));
    await expect(probeHttp('http://x.test', 100, fetchImpl)).rejects.toThrow('HTTP 503');
  });
});

describe('withTimeout', () => {
  it('zamanında biten işlemin sonucunu döner', async () => {
    await expect(withTimeout(Promise.resolve(42), 50)).resolves.toBe(42);
  });

  it('süre aşımında hata verir', async () => {
    await expect(withTimeout(new Promise(() => undefined), 10)).rejects.toThrow(/10 ms/);
  });
});
