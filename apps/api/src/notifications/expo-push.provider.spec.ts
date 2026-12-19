import { describe, expect, it, vi } from 'vitest';
import { EXPO_PUSH_URL, ExpoPushProvider } from './expo-push.provider.js';
import type { PushMessage } from './push.provider.js';

const TOKEN = 'ExponentPushToken[abcdEFGH1234_-xy]';
const MESSAGE: PushMessage = {
  title: 'Yeni teklif',
  body: 'Ayşe, "Bisiklet" için 1.250,00 ₺ teklif etti.',
  url: 'https://argus.com.tr/mesajlar/c1',
  target: { page: 'conversation', params: { id: 'c1' } },
};

function reply(status: number, body: unknown) {
  return vi.fn(async () => new Response(JSON.stringify(body), { status }));
}

describe('ExpoPushProvider', () => {
  it('tek iletiyi Expo uç noktasına gönderir; hedef veride, erişim tokenı başlıkta', async () => {
    const fetcher = reply(200, { data: [{ status: 'ok', id: 'r1' }] });
    const provider = new ExpoPushProvider('secret-token', fetcher as typeof fetch);
    expect(await provider.send({ platform: 'IOS', token: TOKEN }, MESSAGE)).toBe('sent');

    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(EXPO_PUSH_URL);
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer secret-token');
    expect(JSON.parse(init.body as string)).toEqual([
      {
        to: TOKEN,
        title: MESSAGE.title,
        body: MESSAGE.body,
        data: { url: MESSAGE.url, page: 'conversation', params: { id: 'c1' } },
        sound: 'default',
        priority: 'high',
      },
    ]);
  });

  it('erişim tokenı yoksa yetki başlığı gitmez; yeni biçimli token da geçerli', async () => {
    const fetcher = reply(200, { data: [{ status: 'ok' }] });
    const provider = new ExpoPushProvider('', fetcher as typeof fetch);
    const result = await provider.send(
      { platform: 'ANDROID', token: 'ExpoPushToken[zzzzYYYY9999]' },
      { ...MESSAGE, target: { page: 'account' } },
    );
    expect(result).toBe('sent');
    const init = (fetcher.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.headers).not.toHaveProperty('authorization');
    expect(JSON.parse(init.body as string)[0].data.params).toEqual({});
  });

  it('kayıtsız cihaz geçersiz token; web ve Expo dışı token gönderilmez', async () => {
    const fetcher = reply(200, {
      data: [{ status: 'error', message: 'x', details: { error: 'DeviceNotRegistered' } }],
    });
    const provider = new ExpoPushProvider('', fetcher as typeof fetch);
    expect(await provider.send({ platform: 'IOS', token: TOKEN }, MESSAGE)).toBe('invalidToken');
    expect(await provider.send({ platform: 'WEB', token: '{"endpoint":"x"}' }, MESSAGE)).toBe(
      'unsupported',
    );
    expect(await provider.send({ platform: 'ANDROID', token: 'fcm-raw-token-123' }, MESSAGE)).toBe(
      'invalidToken',
    );
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('geçici ve bilinmeyen hatalar yükselir (kuyruk yeniden dener)', async () => {
    const limited = new ExpoPushProvider('', reply(429, { errors: [] }) as typeof fetch);
    await expect(limited.send({ platform: 'IOS', token: TOKEN }, MESSAGE)).rejects.toThrow('429');

    const rejected = new ExpoPushProvider(
      '',
      reply(200, {
        data: [{ status: 'error', details: { error: 'MessageRateExceeded' } }],
      }) as typeof fetch,
    );
    await expect(rejected.send({ platform: 'IOS', token: TOKEN }, MESSAGE)).rejects.toThrow(
      'MessageRateExceeded',
    );

    const empty = new ExpoPushProvider('', reply(200, {}) as typeof fetch);
    await expect(empty.send({ platform: 'IOS', token: TOKEN }, MESSAGE)).rejects.toThrow('unknown');
  });
});
