import { copyFile, mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { createWorker, OEM, type Worker } from 'tesseract.js';
import { ENV, type Env } from '../config/env.js';

/** Türkçe, Bulgarca ve İngilizce (CLAUDE.md 6.2). */
const LANGUAGES = ['tur', 'bul', 'eng'] as const;
/** Okunması bundan uzun süren görsel atlanır (işçiyi kilitlemesin). */
const TIMEOUT_MS = 30_000;

/**
 * Fotoğraftaki yazıyı okur (tesseract.js, yerel; ADR-0014). Dil verisi npm paketlerinden gelir
 * (`@tesseract.js-data/*`, LSTM "best_int"); çalışırken internetten hiçbir şey indirilmez.
 * İşçi ilk kullanımda açılır ve süreç boyunca kalır. `OCR_ENABLED=false` ise okumaz.
 */
@Injectable()
export class OcrService implements OnModuleDestroy {
  private readonly logger = new Logger(OcrService.name);
  private worker: Promise<Worker> | undefined;
  private langDir: string | undefined;

  constructor(@Inject(ENV) private readonly env: Env) {}

  get enabled(): boolean {
    return this.env.OCR_ENABLED;
  }

  /** Görseldeki yazı; kapalıysa veya okunamazsa null (OCR hatası fotoğrafı reddettirmez). */
  async read(image: Uint8Array): Promise<string | null> {
    if (!this.enabled) return null;
    let timer: NodeJS.Timeout | undefined;
    try {
      const worker = await this.getWorker();
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('OCR zaman aşımı')), TIMEOUT_MS);
      });
      const buffer = Buffer.from(image.buffer, image.byteOffset, image.byteLength);
      const result = await Promise.race([worker.recognize(buffer), timeout]);
      return result.data.text;
    } catch (error) {
      this.logger.warn(`Fotoğraf yazısı okunamadı: ${String(error)}`);
      // Takılan veya bozulan işçi kapatılır; sonraki okuma yenisini açar.
      await this.reset();
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.reset();
    if (this.langDir) await rm(this.langDir, { recursive: true, force: true });
  }

  private getWorker(): Promise<Worker> {
    this.worker ??= this.start().catch((error: unknown) => {
      this.worker = undefined;
      throw error;
    });
    return this.worker;
  }

  private async start(): Promise<Worker> {
    // tesseract.js tek bir dil klasörü bekler; paketler ayrı klasörlerde olduğundan dosyalar
    // süreç başına geçici bir klasöre kopyalanır.
    if (!this.langDir) {
      const dir = await mkdtemp(join(tmpdir(), 'argus-ocr-'));
      const require = createRequire(import.meta.url);
      for (const lang of LANGUAGES) {
        const pkg = dirname(require.resolve(`@tesseract.js-data/${lang}/package.json`));
        await copyFile(
          join(pkg, '4.0.0_best_int', `${lang}.traineddata.gz`),
          join(dir, `${lang}.traineddata.gz`),
        );
      }
      this.langDir = dir;
    }
    return createWorker([...LANGUAGES], OEM.LSTM_ONLY, {
      langPath: this.langDir,
      cacheMethod: 'none',
      errorHandler: (error: unknown) => this.logger.warn(`OCR işçisi: ${String(error)}`),
    });
  }

  private async reset(): Promise<void> {
    const worker = this.worker;
    this.worker = undefined;
    if (!worker) return;
    await worker.then((w) => w.terminate()).catch(() => undefined);
  }
}
