import { describe, expect, it, vi } from 'vitest';
import type { StorageService } from '../storage/storage.service.js';
import { SupportFilesService } from './support-files.service.js';

vi.mock('../listings/image-processor.js', () => {
  class ImageRejected extends Error {}
  return {
    ImageRejected,
    processMessageImage: vi.fn(async (input: Uint8Array) => {
      if (input[0] === 0) throw new ImageRejected('bad');
      if (input[0] === 1) throw new Error('sharp down');
      return { variants: [{ body: new Uint8Array([9, 9]) }] };
    }),
  };
});

const USER = '0190a000-0000-7000-8000-000000000001';
const UPLOAD = `uploads/support/tr/${USER}/0190a000-0000-7000-8000-0000000000aa`;
const UPLOAD2 = `uploads/support/tr/${USER}/0190a000-0000-7000-8000-0000000000bb`;

function setup(objects: Record<string, { contentType: string; size: number; body: Uint8Array }>) {
  const storage = {
    createUpload: vi.fn(async (key: string) => ({ key, uploadUrl: 'https://s3/put' })),
    head: vi.fn(async (key: string) => objects[key]),
    peek: vi.fn(async (key: string, bytes: number) => objects[key]!.body.subarray(0, bytes)),
    get: vi.fn(async (key: string) => objects[key]!.body),
    copy: vi.fn(async () => undefined),
    put: vi.fn(async () => undefined),
    delete: vi.fn(async (_key: string) => undefined),
    createDownload: vi.fn(
      async (key: string, _ttl: number, name?: string) => `${key}?${name ?? ''}`,
    ),
  };
  return { storage, files: new SupportFilesService(storage as unknown as StorageService) };
}

const pdf = new TextEncoder().encode('%PDF-1.7 ...');

describe('SupportFilesService', () => {
  it('yükleme adresi kullanıcının geçici önekinde; tür ve boyut denetlenir', async () => {
    const { files, storage } = setup({});
    await files.createUpload('TR', USER, { contentType: 'application/pdf', size: 1000 });
    expect(storage.createUpload).toHaveBeenCalledWith(
      expect.stringMatching(new RegExp(`^uploads/support/tr/${USER}/[0-9a-f-]{36}$`)),
      'application/pdf',
      1000,
    );
    expect(() =>
      files.createUpload('TR', USER, { contentType: 'image/png', size: 50 * 1024 * 1024 }),
    ).toThrow();
    expect(() =>
      files.createUpload('TR', USER, { contentType: 'text/html' as 'image/png', size: 10 }),
    ).toThrow();
  });

  it('anahtarlar tekrarsız, sınırlı ve kullanıcının önekinde olmalı', () => {
    const { files } = setup({});
    expect(files.keys('TR', USER, [UPLOAD, UPLOAD])).toEqual([UPLOAD]);
    expect(() => files.keys('TR', USER, ['uploads/support/tr/other/x'])).toThrow();
    expect(() => files.keys('TR', USER, [`${UPLOAD}/../x`])).toThrow();
    const many = Array.from(
      { length: 6 },
      (_, i) => `uploads/support/tr/${USER}/0190a000-0000-7000-8000-00000000000${i}`,
    );
    expect(() => files.keys('TR', USER, many)).toThrow();
  });

  it('PDF doğrulanıp kalıcı yere kopyalanır, görsel WebP olarak yeniden yazılır', async () => {
    const { files, storage } = setup({
      [UPLOAD]: { contentType: 'application/pdf', size: pdf.length, body: pdf },
      [UPLOAD2]: { contentType: 'image/png', size: 3, body: new Uint8Array([5, 5, 5]) },
    });
    const stored = await files.store('TR', USER, [UPLOAD, UPLOAD2]);
    expect(stored[0]).toMatchObject({ contentType: 'application/pdf', size: pdf.length });
    expect(stored[0]!.key).toMatch(new RegExp(`^support/tr/${USER}/.+\\.pdf$`));
    expect(stored[1]).toMatchObject({ contentType: 'image/webp', size: 2 });
    expect(storage.put).toHaveBeenCalledWith(
      stored[1]!.key,
      expect.any(Uint8Array),
      'image/webp',
      'private',
    );
    expect(storage.delete).toHaveBeenCalledWith(UPLOAD);
    expect(storage.delete).toHaveBeenCalledWith(UPLOAD2);
    // PDF indirme olarak verilir; görsel tarayıcıda açılır.
    expect(await files.download(stored[0]!, 0)).toContain('attachment-1.pdf');
    expect(await files.download(stored[1]!, 1)).toBe(`${stored[1]!.key}?`);
  });

  it('sahte PDF ve çözülemeyen görsel reddedilir; taşınanlar silinir', async () => {
    const html = new TextEncoder().encode('<html>');
    const { files, storage } = setup({
      [UPLOAD]: { contentType: 'application/pdf', size: pdf.length, body: pdf },
      [UPLOAD2]: { contentType: 'application/pdf', size: html.length, body: html },
    });
    await expect(files.store('TR', USER, [UPLOAD, UPLOAD2])).rejects.toMatchObject({
      key: 'support.errors.fileInvalid',
    });
    const moved = storage.copy.mock.calls.length;
    expect(moved).toBe(1);
    expect(storage.delete).toHaveBeenCalledWith(UPLOAD2);
    expect(storage.delete.mock.calls.some(([key]) => String(key).startsWith('support/tr/'))).toBe(
      true,
    );

    const bad = setup({
      [UPLOAD]: { contentType: 'image/png', size: 1, body: new Uint8Array([0]) },
    });
    await expect(bad.files.store('TR', USER, [UPLOAD])).rejects.toBeTruthy();
    expect(bad.storage.delete).toHaveBeenCalledWith(UPLOAD);
  });

  it('yüklenmemiş, büyük veya türü uymayan dosya reddedilir; altyapı hatası iletilir', async () => {
    const { files } = setup({
      [UPLOAD2]: { contentType: 'image/png', size: 50 * 1024 * 1024, body: new Uint8Array([5]) },
    });
    await expect(files.store('TR', USER, [UPLOAD])).rejects.toBeTruthy();
    await expect(files.store('TR', USER, [UPLOAD2])).rejects.toBeTruthy();
    const down = setup({
      [UPLOAD]: { contentType: 'image/png', size: 1, body: new Uint8Array([1]) },
    });
    await expect(down.files.store('TR', USER, [UPLOAD])).rejects.toThrow('sharp down');
  });

  it('guarded: iş başarısızsa taşınan dosyalar silinir', async () => {
    const { files, storage } = setup({});
    const stored = [{ key: 'support/tr/u/a.webp', contentType: 'image/webp', size: 1 }];
    await expect(files.guarded(stored, () => Promise.reject(new Error('db')))).rejects.toThrow(
      'db',
    );
    expect(storage.delete).toHaveBeenCalledWith('support/tr/u/a.webp');
    await expect(files.guarded(stored, async () => 7)).resolves.toBe(7);
  });
});
