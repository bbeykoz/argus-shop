import { testEnv } from '../test-env.js';
import { StorageService } from './storage.service.js';

function setup(overrides: Record<string, string> = {}) {
  const service = new StorageService(testEnv(overrides));
  const send = vi.fn();
  (service as unknown as { client: { send: typeof send } }).client.send = send;
  return { service, send };
}

describe('StorageService', () => {
  it('imzalı PUT adresi tür ve boyutu imzalar; dış uç nokta kullanılır', async () => {
    const { service } = setup({ S3_PUBLIC_ENDPOINT: 'http://cdn.example.test:9000' });
    const ticket = await service.createUpload('kyc/a.pdf', 'application/pdf', 2048);
    const url = new URL(ticket.uploadUrl);
    expect(url.origin).toBe('http://cdn.example.test:9000');
    expect(url.pathname).toBe('/argus-media/kyc/a.pdf');
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toContain('content-length');
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toContain('content-type');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('600');
    expect(ticket.headers).toEqual({ 'Content-Type': 'application/pdf', 'Content-Length': '2048' });
    service.onModuleDestroy();
  });

  it('dış uç nokta yoksa iç uç nokta kullanılır', async () => {
    const { service } = setup();
    const ticket = await service.createUpload('a.png', 'image/png', 1);
    expect(new URL(ticket.uploadUrl).origin).toBe('http://localhost:9000');
  });

  it('head: varsa tür ve boyut; 404/403 undefined; diğer hatalar fırlatılır', async () => {
    const { service, send } = setup();
    send.mockResolvedValueOnce({ ContentType: 'application/pdf', ContentLength: 10 });
    await expect(service.head('a')).resolves.toEqual({ contentType: 'application/pdf', size: 10 });
    send.mockResolvedValueOnce({});
    await expect(service.head('a')).resolves.toEqual({ contentType: '', size: 0 });
    send.mockRejectedValueOnce({ $metadata: { httpStatusCode: 404 } });
    await expect(service.head('a')).resolves.toBeUndefined();
    send.mockRejectedValueOnce({ $metadata: { httpStatusCode: 403 } });
    await expect(service.head('a')).resolves.toBeUndefined();
    send.mockRejectedValueOnce(new Error('network'));
    await expect(service.head('a')).rejects.toThrow('network');
  });
});
