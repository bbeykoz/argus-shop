// @vitest-environment node
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { ReadableStream } from 'node:stream/web';
import { afterEach, expect, it } from 'vitest';
import { putStream } from './put-stream';

let server: Server | undefined;
afterEach(() => server?.close());

async function listen(status: number) {
  const seen: { headers?: IncomingHttpHeaders; body?: string } = {};
  server = createServer((request, response) => {
    seen.headers = request.headers;
    let body = '';
    request.on('data', (chunk) => (body += String(chunk)));
    request.on('end', () => {
      seen.body = body;
      response.writeHead(status).end();
    });
  });
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
  return { seen, url: `http://127.0.0.1:${(server!.address() as AddressInfo).port}/kova/anahtar` };
}

const stream = (text: string) => new Blob([text]).stream() as unknown as ReadableStream;

it('gövdeyi boyutuyla aktarır ve deponun yanıt kodunu döner', async () => {
  const { seen, url } = await listen(200);
  await expect(putStream(url, { 'Content-Type': 'video/mp4' }, stream('merhaba'), 7)).resolves.toBe(
    200,
  );
  expect(seen.body).toBe('merhaba');
  expect(seen.headers).toMatchObject({ 'content-length': '7', 'content-type': 'video/mp4' });
  expect(seen.headers!['transfer-encoding']).toBeUndefined();
});

it('deponun reddi kod olarak döner; depo yoksa hata', async () => {
  const { url } = await listen(403);
  await expect(putStream(url, {}, stream('x'), 1)).resolves.toBe(403);
  await expect(putStream('http://127.0.0.1:1/', {}, stream('x'), 1)).rejects.toThrow();
});
