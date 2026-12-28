import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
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

  it('publicUrl: yalnızca public/ öneki; CDN adresi verilirse o kullanılır', () => {
    expect(setup().service.publicUrl('public/a.webp')).toBe(
      'http://localhost:9000/argus-media/public/a.webp',
    );
    const cdn = setup({ MEDIA_PUBLIC_URL: 'https://cdn.argus.test/media/' }).service;
    expect(cdn.publicUrl('public/a.webp')).toBe('https://cdn.argus.test/media/public/a.webp');
    expect(() => cdn.publicUrl('uploads/a')).toThrow('Herkese açık olmayan');
  });

  it('get: boyut sınırını aşan veya gövdesiz nesneyi reddeder', async () => {
    const { service, send } = setup();
    const body = (bytes: number[]) => ({
      transformToByteArray: async () => new Uint8Array(bytes),
    });
    send.mockResolvedValueOnce({ ContentLength: 3, Body: body([1, 2, 3]) });
    await expect(service.get('a', 10)).resolves.toEqual(new Uint8Array([1, 2, 3]));
    send.mockResolvedValueOnce({ ContentLength: 11, Body: body([]) });
    await expect(service.get('a', 10)).rejects.toThrow('çok büyük');
    send.mockResolvedValueOnce({ Body: body(Array.from({ length: 11 }, () => 0)) });
    await expect(service.get('a', 10)).rejects.toThrow('okunamadı');
    send.mockResolvedValueOnce({});
    await expect(service.get('a', 10)).rejects.toThrow('okunamadı');
  });

  it('put: önbellek başlığı isteğe bağlı', async () => {
    const { service, send } = setup();
    await service.put('public/a.webp', new Uint8Array([1]), 'image/webp', 'public, max-age=1');
    await service.put('exports/a.json', '{}', 'application/json');
    const inputs = send.mock.calls.map((c) => (c[0] as { input: Record<string, unknown> }).input);
    expect(inputs[0]).toMatchObject({ CacheControl: 'public, max-age=1' });
    expect(inputs[1]).not.toHaveProperty('CacheControl');
  });

  it('list: sayfaları devam belirteciyle gezer, anahtarsız kaydı atlar', async () => {
    const { service, send } = setup();
    const at = new Date('2026-12-23T00:00:00Z');
    send.mockResolvedValueOnce({
      Contents: [{ Key: 'uploads/a', LastModified: at }, { Key: 'uploads/b' }],
      IsTruncated: true,
      NextContinuationToken: 't1',
    });
    send.mockResolvedValueOnce({ Contents: [{ Key: 'uploads/c', LastModified: at }] });
    const pages = [];
    for await (const page of service.list('uploads/')) pages.push(page);
    expect(pages).toEqual([
      [{ key: 'uploads/a', lastModified: at }],
      [{ key: 'uploads/c', lastModified: at }],
    ]);
    const inputs = send.mock.calls.map((c) => (c[0] as { input: Record<string, unknown> }).input);
    expect(inputs[0]).not.toHaveProperty('ContinuationToken');
    expect(inputs[1]).toMatchObject({ Prefix: 'uploads/', ContinuationToken: 't1' });
  });

  it('toFile ve fromFile: yerel dosyayla akış; sınırı aşan nesne yazılmaz', async () => {
    const { service, send } = setup();
    const dir = await mkdtemp(join(tmpdir(), 'argus-storage-'));
    try {
      const path = join(dir, 'video');
      const body = () => ({ Body: Readable.from([Buffer.from('ab'), Buffer.from('cd')]) });
      send.mockResolvedValueOnce(body());
      await service.toFile('a', path, 4);
      expect(await readFile(path, 'utf8')).toBe('abcd');
      send.mockResolvedValueOnce(body());
      await expect(service.toFile('a', path, 3)).rejects.toThrow('çok büyük');
      send.mockResolvedValueOnce({ Body: undefined });
      await expect(service.toFile('a', path, 3)).rejects.toThrow('okunamadı');

      await writeFile(path, 'islenmis');
      let written = '';
      send.mockImplementation(async (command: { input: { Body: Readable } }) => {
        for await (const part of command.input.Body) written += String(part);
        return {};
      });
      await service.fromFile('b', path, 'video/mp4', 'public');
      expect(written).toBe('islenmis');
      const put = (send.mock.calls.at(-1)![0] as { input: Record<string, unknown> }).input;
      expect(put).toMatchObject({ Key: 'b', ContentLength: 8, CacheControl: 'public' });
      await service.fromFile('b', path, 'video/mp4');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('range ve rewrite: aralıklı okur, akışla yamalayıp yazar', async () => {
    const { service, send } = setup();
    send.mockResolvedValueOnce({
      Body: { transformToByteArray: async () => new Uint8Array([5, 6, 7]) },
    });
    await expect(service.range('a', 10, 2)).resolves.toEqual(new Uint8Array([5, 6]));
    expect((send.mock.calls[0]![0] as { input: { Range: string } }).input.Range).toBe(
      'bytes=10-11',
    );

    let written: Buffer | undefined;
    send.mockResolvedValueOnce({ Body: Readable.from([Buffer.from([1, 2]), Buffer.from([3, 4])]) });
    send.mockImplementationOnce(async (command: { input: { Body: Readable } }) => {
      const parts: Buffer[] = [];
      for await (const part of command.input.Body) parts.push(part as Buffer);
      written = Buffer.concat(parts);
      return {};
    });
    await service.rewrite('from', 'to', 4, 'video/mp4', (chunk, offset) => {
      if (offset === 2) chunk[0] = 9;
    });
    expect([...written!]).toEqual([1, 2, 9, 4]);
    const put = (send.mock.calls[2]![0] as { input: Record<string, unknown> }).input;
    expect(put).toMatchObject({ Key: 'to', ContentLength: 4, ContentType: 'video/mp4' });

    send.mockResolvedValueOnce({ Body: undefined });
    await expect(service.rewrite('from', 'to', 4, 'video/mp4', () => undefined)).rejects.toThrow(
      'okunamadı',
    );
  });
});
