import { randomUUID } from 'node:crypto';
import { getMarketConfig } from '@argus/config';
import type { Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AppException } from '../common/app.exception.js';
import { ImageRejected, processMessageImage } from '../listings/image-processor.js';
import { StorageService } from '../storage/storage.service.js';
import {
  isPdf,
  maxBytesFor,
  PDF_MAGIC,
  SUPPORT_FILE_URL_TTL,
  supportFileKind,
  supportFilePrefix,
  supportUploadPrefix,
} from './support-rules.js';
import type { SupportUploadInput } from './support.schemas.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export interface StoredFile {
  readonly key: string;
  readonly contentType: string;
  readonly size: number;
}

const invalid = (field: string, code = 'invalid') =>
  new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
    fields: [{ field, code }],
  });
const rejected = () =>
  new AppException('support.errors.fileInvalid', HttpStatus.UNPROCESSABLE_ENTITY);

/**
 * Destek ekleri (Faz 8j, ADR-0062). Tarayıcı imzalı adresle geçici yere yükler; ileti
 * gönderilince dosya doğrulanıp kalıcı, gizli yere taşınır. Görsel çözülüp yeniden kodlanır
 * (meta veri temizliği, WebP); PDF baş baytlarından doğrulanır ve yalnızca indirme olarak verilir.
 */
@Injectable()
export class SupportFilesService {
  constructor(private readonly storage: StorageService) {}

  createUpload(market: Market, userId: string, input: SupportUploadInput) {
    const rules = getMarketConfig(market).support.attachments;
    if (rules.max === 0) throw invalid('contentType');
    const kind = supportFileKind(input.contentType);
    if (!kind) throw invalid('contentType');
    if (input.size > maxBytesFor(kind, rules)) throw invalid('size', 'too_big');
    const key = `${supportUploadPrefix(market, userId)}${randomUUID()}`;
    return this.storage.createUpload(key, input.contentType, input.size);
  }

  /** Yükleme anahtarları: tekrarsız, sınır içinde, bu kullanıcının geçici önekinde. */
  keys(market: Market, userId: string, keys: readonly string[]): string[] {
    const unique = [...new Set(keys)];
    if (unique.length > getMarketConfig(market).support.attachments.max) {
      throw invalid('uploadKeys', 'too_big');
    }
    const prefix = supportUploadPrefix(market, userId);
    for (const key of unique) {
      if (!key.startsWith(prefix) || !UUID.test(key.slice(prefix.length))) {
        throw invalid('uploadKeys');
      }
    }
    return unique;
  }

  /** Dosyaları doğrular ve taşır; biri geçersizse o ana kadar taşınanlar da silinir. */
  async store(market: Market, userId: string, keys: readonly string[]): Promise<StoredFile[]> {
    const stored: StoredFile[] = [];
    try {
      for (const key of keys) stored.push(await this.storeOne(market, userId, key));
    } catch (error) {
      await this.discard(stored.map((f) => f.key));
      throw error;
    }
    return stored;
  }

  /** İşlem başarısız olursa taşınan dosyaları siler (kayıtsız dosya kalmasın). */
  async guarded<T>(files: readonly StoredFile[], work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      await this.discard(files.map((f) => f.key));
      throw error;
    }
  }

  async discard(keys: readonly string[]): Promise<void> {
    await Promise.all(keys.map((key) => this.storage.delete(key).catch(() => undefined)));
  }

  /** Süreli indirme adresi; PDF tarayıcıda açılmaz, indirilir. */
  download(file: { key: string; contentType: string }, index: number): Promise<string> {
    return file.contentType === 'image/webp'
      ? this.storage.createDownload(file.key, SUPPORT_FILE_URL_TTL)
      : this.storage.createDownload(file.key, SUPPORT_FILE_URL_TTL, `attachment-${index + 1}.pdf`);
  }

  private async storeOne(market: Market, userId: string, key: string): Promise<StoredFile> {
    const rules = getMarketConfig(market).support.attachments;
    const object = await this.storage.head(key);
    const kind = object ? supportFileKind(object.contentType) : null;
    if (!object || !kind || object.size <= 0 || object.size > maxBytesFor(kind, rules)) {
      throw rejected();
    }
    const target = `${supportFilePrefix(market, userId)}${randomUUID()}`;
    if (kind === 'PDF') {
      if (!isPdf(await this.storage.peek(key, PDF_MAGIC.length))) {
        await this.storage.delete(key);
        throw rejected();
      }
      const pdf = `${target}.pdf`;
      await this.storage.copy(key, pdf);
      await this.storage.delete(key);
      return { key: pdf, contentType: object.contentType, size: object.size };
    }
    let body: Uint8Array;
    try {
      const processed = await processMessageImage(
        await this.storage.get(key, maxBytesFor(kind, rules)),
      );
      body = processed.variants.at(-1)!.body;
    } catch (error) {
      if (!(error instanceof ImageRejected)) throw error;
      await this.storage.delete(key);
      throw rejected();
    }
    const webp = `${target}.webp`;
    await this.storage.put(webp, body, 'image/webp', 'private');
    await this.storage.delete(key);
    return { key: webp, contentType: 'image/webp', size: body.length };
  }
}
