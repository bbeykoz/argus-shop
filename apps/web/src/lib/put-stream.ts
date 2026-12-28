import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream } from 'node:stream/web';

/**
 * Gelen gövdeyi belleğe almadan imzalı adrese aktarır (ilan videosu). `fetch` akış gövdesini
 * parçalı gönderir; S3 uyumlu depo ise boyutu başta ister, bu yüzden doğrudan `http` kullanılır.
 * Dönen değer deponun yanıt kodudur; bağlantı koparsa hata fırlatır.
 */
export async function putStream(
  url: string,
  headers: Readonly<Record<string, string>>,
  body: ReadableStream,
  size: number,
): Promise<number> {
  const target = new URL(url);
  const send = target.protocol === 'https:' ? httpsRequest : httpRequest;
  const request = send(target, {
    method: 'PUT',
    headers: { ...headers, 'Content-Length': String(size) },
  });
  const status = new Promise<number>((resolve, reject) => {
    request.once('response', (response) => {
      response.resume();
      resolve(response.statusCode ?? 0);
    });
    request.once('error', reject);
  });
  // Yazma hatası da bu söze düşer; ikisinden biri beklenirken diğeri işlenmemiş kalmasın.
  const [, code] = await Promise.all([pipeline(Readable.fromWeb(body), request), status]);
  return code;
}
