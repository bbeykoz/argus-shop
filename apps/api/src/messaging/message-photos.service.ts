import { randomUUID } from 'node:crypto';
import { getMarketConfig } from '@argus/config';
import type { Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { UUID } from '../catalog/catalog.service.js';
import { AppException } from '../common/app.exception.js';
import { ImageRejected, processMessageImage } from '../listings/image-processor.js';
import { PHOTO_CONTENT_TYPES } from '../listings/listing-photos.js';
import { OcrService } from '../moderation/ocr.service.js';
import { StorageService } from '../storage/storage.service.js';
import { ConversationsService, messagePhotoFile, type Located } from './conversations.service.js';
import { MessagingFraudService } from './messaging-fraud.service.js';

/** Yüklenen dosyanın geçici yeri: sohbet başına. */
export const messageUploadPrefix = (market: Market, conversationId: string) =>
  `uploads/messages/${market.toLowerCase()}/${conversationId}/`;
/** İşlenmiş fotoğrafın gizli anahtarı (boyut eklenir); herkese açık önekte değil. */
const photoKeyFor = (market: Market, conversationId: string) =>
  `messages/${market.toLowerCase()}/${conversationId}/${randomUUID()}`;

const photoMissing = () =>
  new AppException('listing.errors.photoMissing', HttpStatus.UNPROCESSABLE_ENTITY);

/**
 * Mesajda fotoğraf (Faz 4d, ADR-0027). Yükleme ilan fotoğrafı gibi imzalı adresle yapılır;
 * kayıtta görsel hemen işlenir (yön, meta veri temizliği, iki WebP boyutu) ve gizli anahtara
 * yazılır. Görüntüleme süreli imzalı adresle, yalnızca sohbetin taraflarına. Fotoğraftaki yazı
 * (OCR açıksa) metin iletisiyle aynı dolandırıcılık taramasından geçer.
 */
@Injectable()
export class MessagePhotosService {
  constructor(
    private readonly conversations: ConversationsService,
    private readonly storage: StorageService,
    private readonly fraud: MessagingFraudService,
    private readonly ocr: OcrService,
  ) {}

  async createUpload(auth: AuthUser, publicId: string, contentType: string, size: number) {
    const located = await this.sendable(auth, publicId);
    this.assertFile(located.market, contentType, size);
    const key = `${messageUploadPrefix(located.market, located.conversation.id)}${randomUUID()}`;
    return this.storage.createUpload(key, contentType, size);
  }

  async send(auth: AuthUser, publicId: string, uploadKey: string) {
    const located = await this.sendable(auth, publicId);
    const prefix = messageUploadPrefix(located.market, located.conversation.id);
    if (!uploadKey.startsWith(prefix) || !UUID.test(uploadKey.slice(prefix.length))) {
      throw photoMissing();
    }
    const object = await this.storage.head(uploadKey);
    if (!object) throw photoMissing();
    this.assertFile(located.market, object.contentType, object.size);

    const input = await this.storage.get(uploadKey, this.maxBytes(located.market));
    let processed;
    try {
      processed = await processMessageImage(input);
    } catch (error) {
      if (!(error instanceof ImageRejected)) throw error;
      await this.storage.delete(uploadKey);
      throw new AppException('messaging.errors.photoInvalid', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    // Okunan metinde doğrulanmış sahte alan adı varsa fotoğraf saklanmaz (ADR-0049).
    const full = processed.variants.at(-1)!.body;
    const text = this.ocr.enabled ? await this.ocr.read(full) : null;
    if (text) {
      const conversation = { market: located.market, id: located.conversation.id };
      try {
        await this.fraud.assertNoPhishing(auth, conversation, text);
      } catch (error) {
        await this.storage.delete(uploadKey);
        throw error;
      }
    }
    const warnings = text ? this.fraud.scan(text) : [];

    const photoKey = photoKeyFor(located.market, located.conversation.id);
    await Promise.all(
      processed.variants.map((v) =>
        this.storage.put(messagePhotoFile(photoKey, v.size), v.body, 'image/webp', 'private'),
      ),
    );
    await this.storage.delete(uploadKey);
    const message = await this.conversations.append(located, {
      kind: 'PHOTO',
      side: located.side,
      photoKey,
      warnings,
    });
    await this.fraud.strike(
      auth,
      { market: located.market, id: located.conversation.id },
      message.id,
      warnings,
    );
    const row = { ...message, offer: null };
    await this.conversations.publishMessage(located, row);
    return this.conversations.messageView(located, row, await this.conversations.photoUrls([row]));
  }

  /** Taraf, gönderebilir hesap, engel yok. */
  private async sendable(auth: AuthUser, publicId: string): Promise<Located> {
    const located = await this.conversations.locate(auth, publicId);
    await this.conversations.assertCanSend(auth);
    await this.conversations.assertNotBlocked(located);
    return located;
  }

  private maxBytes(market: Market): number {
    return getMarketConfig(market).listing.photos.maxBytes;
  }

  private assertFile(market: Market, contentType: string, size: number): void {
    if (!(PHOTO_CONTENT_TYPES as readonly string[]).includes(contentType)) {
      throw new AppException('listing.errors.photoTypeInvalid', HttpStatus.BAD_REQUEST, {
        fields: [{ field: 'contentType', code: 'invalid_value' }],
      });
    }
    const maxBytes = this.maxBytes(market);
    if (size <= 0 || size > maxBytes) {
      throw new AppException('listing.errors.photoTooLarge', HttpStatus.BAD_REQUEST, {
        values: { max: Math.floor(maxBytes / (1024 * 1024)) },
        fields: [{ field: 'size', code: 'too_big' }],
      });
    }
  }
}
