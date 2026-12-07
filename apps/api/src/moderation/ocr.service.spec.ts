import { readFile } from 'node:fs/promises';
import { testEnv } from '../test-env.js';
import { OcrService } from './ocr.service.js';

const fixture = (name: string) => readFile(new URL(`../../test/fixtures/${name}`, import.meta.url));

describe('OcrService (yerel tesseract.js)', () => {
  const service = new OcrService(testEnv());
  afterAll(() => service.onModuleDestroy());

  it('görseldeki yazıyı internetsiz okur', async () => {
    const text = await service.read(await fixture('ocr-phone.png'));
    expect(text).toContain('0532 123 45 67');
    expect(text?.toLowerCase()).toContain('bisiklet');
  }, 30_000);

  it('okunamayan görselde null döner ve işçiyi yeniler', async () => {
    expect(await service.read(new Uint8Array([1, 2, 3, 4]))).toBeNull();
    // Yeni işçi açılır ve okumaya devam eder.
    expect(await service.read(await fixture('ocr-term.png'))).toMatch(/replika/i);
  }, 30_000);

  it('kapalıyken okumaz', async () => {
    const off = new OcrService(testEnv({ OCR_ENABLED: 'false' }));
    expect(off.enabled).toBe(false);
    expect(await off.read(await fixture('ocr-phone.png'))).toBeNull();
    await off.onModuleDestroy();
  });
});
