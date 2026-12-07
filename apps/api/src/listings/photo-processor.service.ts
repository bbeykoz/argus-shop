import { getMarketConfig } from '@argus/config';
import type { Locale, Market } from '@argus/types';
import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { findContacts } from '../moderation/contact.js';
import { ModerationRulesService } from '../moderation/moderation-rules.service.js';
import { foldWords } from '../moderation/normalize.js';
import { OcrService } from '../moderation/ocr.service.js';
import { matchTerms } from '../moderation/scanner.js';
import { StorageService } from '../storage/storage.service.js';
import { DuplicatePhotoFinder } from './duplicate-photos.js';
import { ImageRejected, processImage, type ProcessedImage } from './image-processor.js';
import { ListingModeration, type FlagInput } from './listing-moderation.service.js';
import {
  PHOTO_CACHE_CONTROL,
  photoFiles,
  publicKeyFor,
  variantKey,
  type PhotoRow,
} from './listing-photos.js';

/** Fotoğrafta bulunursa fotoğrafı reddettiren iletişim bilgileri. Ambalajdaki marka adresi
 * (samsung.com) sık görüldüğünden bağlantı ve kullanıcı adı yalnızca işaretlenir. */
const PHOTO_BLOCKING_CONTACTS = new Set(['phone', 'iban', 'email']);

/**
 * Fotoğraf işleme (kuyruk işçisi çağırır). Orijinali okur, işler, herkese açık boyutları yazar ve
 * orijinali siler. Görsel reddedilirse yeniden denenmez; depo hatası BullMQ ile yeniden denenir.
 *
 * Otomatik moderasyon (ADR-0014): fotoğraftaki yazı okunur (OCR). Telefon, IBAN veya e-posta
 * varsa fotoğraf reddedilir; şüpheli ifade, bağlantı ve başka satıcının ilanındaki fotoğrafın
 * kopyası ilanı işaretler. Otomatik modda yayındaki işaretli ilan incelemeye düşer.
 */
@Injectable()
export class PhotoProcessor {
  private readonly logger = new Logger(PhotoProcessor.name);

  constructor(
    private readonly databases: DatabaseRouter,
    private readonly storage: StorageService,
    private readonly ocr: OcrService,
    private readonly rules: ModerationRulesService,
    private readonly duplicates: DuplicatePhotoFinder,
    private readonly moderation: ListingModeration,
  ) {}

  async process(market: Market, photoId: string): Promise<'ready' | 'rejected' | 'skipped'> {
    const db = this.databases.db(market);
    const photo = (await db.listingPhoto.findUnique({ where: { id: photoId } })) as PhotoRow | null;
    if (!photo || photo.status !== 'PROCESSING' || !photo.uploadKey) return 'skipped';
    const listing = await db.listing.findUnique({
      where: { id: photo.listingId },
      select: { sellerId: true, originalLocale: true },
    });
    if (!listing) return 'skipped';

    const maxBytes = getMarketConfig(market).listing.photos.maxBytes;
    const input = await this.storage.get(photo.uploadKey, maxBytes);
    let result;
    try {
      result = await processImage(input);
    } catch (error) {
      if (!(error instanceof ImageRejected)) throw error;
      await this.fail(market, photo, error.reason);
      return 'rejected';
    }
    const text = await this.readText(result);
    if (text && findContacts(text).some((hit) => PHOTO_BLOCKING_CONTACTS.has(hit.kind))) {
      await this.fail(market, photo, 'contact_info');
      return 'rejected';
    }
    const flags = [
      ...(await this.textFlags(market, photo.id, text, listing.originalLocale as Locale)),
      ...(
        await this.duplicates.find(market, { id: photo.id, dHash: result.dHash }, listing.sellerId)
      ).map((relatedListingId): FlagInput => ({
        source: 'DUPLICATE_PHOTO',
        code: 'DUPLICATE',
        photoId: photo.id,
        relatedListingId,
      })),
    ];

    const publicKey = publicKeyFor(market, photo.listingId, photo.id);
    for (const variant of result.variants) {
      await this.storage.put(
        variantKey(publicKey, variant.size),
        variant.body,
        'image/webp',
        PHOTO_CACHE_CONTROL,
      );
    }
    const count = await db.$transaction(async (tx) => {
      const updated = await tx.listingPhoto.updateMany({
        where: { id: photo.id, status: 'PROCESSING' },
        data: {
          status: 'READY',
          publicKey,
          uploadKey: null,
          width: result.width,
          height: result.height,
          dHash: result.dHash,
        },
      });
      if (updated.count > 0 && flags.length > 0) {
        await this.moderation.addFlags(tx, photo.listingId, flags);
        await this.toReview(tx, market, photo.listingId);
      }
      return updated.count;
    });
    // İşlem sürerken fotoğraf (veya ilan) silindiyse yazılan dosyalar da silinir.
    await this.removeFiles(
      count === 0 ? photoFiles({ uploadKey: photo.uploadKey, publicKey }) : [photo.uploadKey],
    );
    return count === 0 ? 'skipped' : 'ready';
  }

  /** Orta boy (filigranlı da olsa okunur) görselin yazısı; OCR kapalıysa null. */
  private async readText(result: ProcessedImage): Promise<string | null> {
    if (!this.ocr.enabled) return null;
    const medium = result.variants.find((v) => v.size === 800) ?? result.variants.at(-1);
    return medium ? this.ocr.read(medium.body) : null;
  }

  private async textFlags(
    market: Market,
    photoId: string,
    text: string | null,
    locale: Locale,
  ): Promise<FlagInput[]> {
    if (!text) return [];
    const flags: FlagInput[] = matchTerms(
      foldWords(text, locale),
      await this.rules.ruleSet(market),
    ).map((hit) => ({
      source: 'PHOTO_TEXT',
      code: hit.reason,
      photoId,
      ruleId: hit.ruleId,
      excerpt: hit.excerpt,
    }));
    if (findContacts(text).length > 0) {
      flags.push({ source: 'PHOTO_TEXT', code: 'CONTACT_LINK', photoId });
    }
    return flags;
  }

  /** Otomatik modda yayındaki veya pasif ilan işaret alınca incelemeye düşer. */
  private async toReview(tx: Prisma.TransactionClient, market: Market, listingId: string) {
    if (this.moderation.reviewMode(market) !== 'auto') return;
    const listing = await tx.listing.findUnique({
      where: { id: listingId },
      select: { status: true },
    });
    if (listing?.status !== 'ACTIVE' && listing?.status !== 'PASSIVE') return;
    await tx.listing.updateMany({
      where: { id: listingId, status: listing.status },
      data: { status: 'PENDING_REVIEW' },
    });
    await tx.listingEvent.create({
      data: {
        listingId,
        fromStatus: listing.status,
        toStatus: 'PENDING_REVIEW',
        actorId: null,
        reason: 'auto_moderation',
      },
    });
  }

  /** Bütün denemeler bitince (depo hatası sürüyorsa) fotoğraf işlenemedi olarak işaretlenir. */
  async markFailed(market: Market, photoId: string): Promise<void> {
    const photo = (await this.databases
      .db(market)
      .listingPhoto.findUnique({ where: { id: photoId } })) as PhotoRow | null;
    if (photo?.status === 'PROCESSING') await this.fail(market, photo, 'processing_error');
  }

  private async fail(market: Market, photo: PhotoRow, reason: string) {
    await this.databases.db(market).listingPhoto.updateMany({
      where: { id: photo.id, status: 'PROCESSING' },
      data: { status: 'FAILED', failReason: reason, uploadKey: null },
    });
    await this.removeFiles(photo.uploadKey ? [photo.uploadKey] : []);
  }

  /** Dosya silme en iyi çaba: hata işi bozmaz, yalnızca loglanır. */
  async removeFiles(keys: readonly string[]): Promise<void> {
    for (const key of keys) {
      await this.storage
        .delete(key)
        .catch((error: unknown) =>
          this.logger.error(`Dosya silinemedi (${key}): ${String(error)}`),
        );
    }
  }
}
