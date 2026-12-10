import { getMarketConfig } from '@argus/config';
import type { Locale, Market } from '@argus/types';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { CatalogService } from '../catalog/catalog.service.js';
import { AppException } from '../common/app.exception.js';
import { ENV, type Env } from '../config/env.js';
import type { Prisma } from '../generated/prisma/client.js';
import { ModerationRulesService } from '../moderation/moderation-rules.service.js';
import { blocking, scanFields, type ScanField, type TermHit } from '../moderation/scanner.js';

type Tx = Prisma.TransactionClient;
export type ReviewMode = 'manual' | 'auto';
export type FlagSource = 'TEXT' | 'PHOTO_TEXT' | 'DUPLICATE_PHOTO';
/** Dolandırıcılık skoru işaretinin kodu (Faz 7d). */
export const FRAUD_FLAG_CODE = 'FRAUD_SCORE';

export interface FlagInput {
  readonly source: FlagSource;
  readonly code: string;
  readonly field?: string | null;
  readonly photoId?: string | null;
  readonly ruleId?: string | null;
  readonly relatedListingId?: string | null;
  readonly excerpt?: string | null;
}

export type TextHit = TermHit & { readonly field: string };

/** Taranan ilan alanları (birleşmiş kayıt). */
export interface ScannableListing {
  readonly categoryId: string;
  readonly title: string;
  readonly description: string;
  readonly neighborhood: string | null;
  readonly originalLocale: Locale;
  readonly attributes: unknown;
}

/**
 * İlanın otomatik moderasyonu (ADR-0014): metin taraması, işaretler (`ListingFlag`) ve inceleme
 * modu. İletişim bilgisi ve engelleyen kural yayını durdurur; şüpheli içerik işaret olur ve
 * ilan moderatöre düşer.
 */
@Injectable()
export class ListingModeration {
  constructor(
    private readonly rules: ModerationRulesService,
    private readonly catalog: CatalogService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Ortam değişkeni (test, acil durum) market ayarını geçersiz kılar. */
  reviewMode(market: Market): ReviewMode {
    return this.env.LISTING_REVIEW_MODE ?? getMarketConfig(market).listing.reviewMode;
  }

  /**
   * İlan metnini tarar. İletişim bilgisi veya engelleyen kural varsa 400 (alan belirtilir,
   * eşleşen ifade söylenmez: kural listesi deneme yanılmayla çıkarılamasın). Şüpheli
   * eşleşmeleri döner.
   */
  async scan(market: Market, listing: ScannableListing): Promise<TextHit[]> {
    const fields = await this.fields(market, listing);
    const result = scanFields(fields, listing.originalLocale, await this.rules.ruleSet(market));
    const block = blocking(result);
    if (block?.type === 'contact') {
      throw new AppException('listing.errors.contactInfo', HttpStatus.BAD_REQUEST, {
        values: { kind: block.kind },
        fields: [{ field: block.field, code: 'contact_info' }],
      });
    }
    if (block?.type === 'prohibited') {
      throw new AppException('listing.errors.prohibited', HttpStatus.BAD_REQUEST, {
        values: { reason: block.reason },
        fields: [{ field: block.field, code: 'prohibited' }],
      });
    }
    return [...result.terms];
  }

  /** Başlık, açıklama, mahalle ve kategorinin serbest metin alanları. */
  private async fields(market: Market, listing: ScannableListing): Promise<ScanField[]> {
    const fields: ScanField[] = [
      { field: 'title', text: listing.title },
      { field: 'description', text: listing.description },
      { field: 'neighborhood', text: listing.neighborhood ?? '' },
    ];
    const values = (listing.attributes ?? {}) as Record<string, unknown>;
    const schema = await this.catalog.effectiveSchema(market, listing.categoryId);
    for (const attribute of schema.attributes) {
      const value = values[attribute.key];
      if (attribute.type === 'TEXT' && typeof value === 'string') {
        fields.push({ field: `attributes.${attribute.key}`, text: value });
      }
    }
    return fields;
  }

  /**
   * Metin işaretlerini taramanın sonucuyla değiştirir (işlem içinde). Moderatörün daha önce
   * onayladığı eşleşme yeniden açılmaz; reddedilen açılır. Açık işaret sayısını döner.
   */
  async syncTextFlags(tx: Tx, listingId: string, hits: readonly TextHit[]): Promise<number> {
    const approved = await tx.listingFlag.findMany({
      where: { listingId, source: 'TEXT', resolution: 'APPROVED' },
      select: { ruleId: true, field: true },
    });
    const accepted = new Set(approved.map((f) => `${f.ruleId}|${f.field}`));
    await tx.listingFlag.deleteMany({ where: { listingId, source: 'TEXT', resolvedAt: null } });
    const fresh = hits.filter((hit) => !accepted.has(`${hit.ruleId}|${hit.field}`));
    for (const hit of fresh) {
      await tx.listingFlag.create({
        data: {
          listingId,
          source: 'TEXT',
          code: hit.reason,
          field: hit.field,
          ruleId: hit.ruleId,
          excerpt: hit.excerpt,
        },
      });
    }
    return this.recount(tx, listingId);
  }

  /**
   * Dolandırıcılık skoru işareti (Faz 7d, ADR-0047): açık eski işaret kalkar; skor eşiği
   * aşarsa yenisi açılır. Moderatörün daha önce onayladığı (incelenmiş) ilanda yeniden açılmaz.
   * `excerpt`: skor ve sinyal kodları. Açık işaret sayısını döner.
   */
  async syncFraudFlag(
    tx: Tx,
    listingId: string,
    risk: {
      readonly score: number;
      readonly review: boolean;
      readonly signals: readonly { code: string }[];
    },
  ): Promise<number> {
    await tx.listingFlag.deleteMany({ where: { listingId, source: 'FRAUD', resolvedAt: null } });
    const vetted = await tx.listingFlag.count({
      where: { listingId, source: 'FRAUD', resolution: 'APPROVED' },
    });
    if (risk.review && vetted === 0) {
      await tx.listingFlag.create({
        data: {
          listingId,
          source: 'FRAUD',
          code: FRAUD_FLAG_CODE,
          excerpt: `${risk.score}: ${risk.signals.map((s) => s.code).join(', ')}`.slice(0, 300),
        },
      });
    }
    return this.recount(tx, listingId);
  }

  /** Fotoğraf işaretleri (yazı, kopya). Açık işaret sayısını döner. */
  async addFlags(tx: Tx, listingId: string, flags: readonly FlagInput[]): Promise<number> {
    for (const flag of flags) {
      await tx.listingFlag.create({
        data: {
          listingId,
          source: flag.source,
          code: flag.code,
          field: flag.field ?? null,
          photoId: flag.photoId ?? null,
          ruleId: flag.ruleId ?? null,
          relatedListingId: flag.relatedListingId ?? null,
          excerpt: flag.excerpt ?? null,
        },
      });
    }
    return this.recount(tx, listingId);
  }

  /** Silinen fotoğrafın açık işaretleri de kalkar. */
  async removePhotoFlags(tx: Tx, listingId: string, photoId: string): Promise<number> {
    await tx.listingFlag.deleteMany({ where: { listingId, photoId, resolvedAt: null } });
    return this.recount(tx, listingId);
  }

  /** Moderatör kararı bütün açık işaretleri çözer. */
  async resolveAll(
    tx: Tx,
    listingId: string,
    resolution: 'APPROVED' | 'REJECTED',
    actorId: string,
  ): Promise<void> {
    await tx.listingFlag.updateMany({
      where: { listingId, resolvedAt: null },
      data: { resolution, resolvedAt: new Date(), resolvedById: actorId },
    });
    await tx.listing.updateMany({ where: { id: listingId }, data: { openFlags: 0 } });
  }

  private async recount(tx: Tx, listingId: string): Promise<number> {
    const open = await tx.listingFlag.count({ where: { listingId, resolvedAt: null } });
    await tx.listing.updateMany({ where: { id: listingId }, data: { openFlags: open } });
    return open;
  }
}
