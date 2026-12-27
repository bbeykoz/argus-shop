import { randomUUID } from 'node:crypto';
import type { MessageKey } from '@argus/i18n';
import type { Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import sharp from 'sharp';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import type { Prisma } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { MAX_INPUT_PIXELS } from '../listings/image-processor.js';
import { StorageService } from '../storage/storage.service.js';
import { CatalogService, UUID } from './catalog.service.js';

export const CATALOG_IMAGE_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
} as const;
export type CatalogImageType = keyof typeof CATALOG_IMAGE_TYPES;
export const MAX_CATALOG_IMAGE_BYTES = 5 * 1024 * 1024;

/** Afişi olabilen kayıtlar: seçenek (oyun) ve kategori (dijital tür). */
export const CATALOG_IMAGE_KINDS = ['options', 'categories'] as const;
export type CatalogImageKind = (typeof CATALOG_IMAGE_KINDS)[number];

const POSTER = { width: 600, height: 800 } as const;
const ICON = { width: 96, height: 96 } as const;
const WEBP_QUALITY = 85;
const CACHE = 'public, max-age=31536000, immutable';

export interface CatalogImageUrls {
  readonly imageUrl: string | null;
  readonly iconUrl: string | null;
}

/** `imageKey` klasörü tutar; afiş ve simge her zaman birlikte yazılır. */
export function catalogImageUrls(
  storage: Pick<StorageService, 'publicUrl'>,
  imageKey: string | null | undefined,
): CatalogImageUrls {
  return imageKey
    ? {
        imageUrl: storage.publicUrl(`${imageKey}/poster.webp`),
        iconUrl: storage.publicUrl(`${imageKey}/icon.webp`),
      }
    : { imageUrl: null, iconUrl: null };
}

const error = (key: MessageKey, status = HttpStatus.UNPROCESSABLE_ENTITY) =>
  new AppException(key, status);

/**
 * Oyun ve dijital tür afişleri (giydirme e1, ADR-0106). Yönetici 3:4 bir görsel yükler; afiş ve
 * simge WebP olarak üretilir. Her yükleme yeni bir klasöre yazılır, eski klasör silinmez: katalog
 * kopyalama anahtarı diğer markete taşır, aynı dosyayı iki market de gösterebilir.
 */
@Injectable()
export class CatalogImagesService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly storage: StorageService,
    private readonly catalog: CatalogService,
    private readonly audit: AuditService,
  ) {}

  /** Afiş için süreli, imzalı yükleme adresi. */
  async createUpload(
    market: Market,
    kind: CatalogImageKind,
    id: string,
    contentType: string,
    size: number,
  ) {
    await this.assertRecord(market, kind, id);
    if (!isImageType(contentType) || size <= 0 || size > MAX_CATALOG_IMAGE_BYTES) {
      throw error('catalog.errors.image');
    }
    const key = `${uploadPrefix(market, id)}${randomUUID()}.${CATALOG_IMAGE_TYPES[contentType]}`;
    return this.storage.createUpload(key, contentType, size);
  }

  /** Yüklenen görseli doğrular, afiş ve simgeyi üretir. Hatada kaydın eski afişi kalır. */
  async setImage(
    market: Market,
    kind: CatalogImageKind,
    id: string,
    key: string,
    actor: AuthUser,
    meta: RequestMeta,
  ): Promise<CatalogImageUrls> {
    await this.assertRecord(market, kind, id);
    const prefix = uploadPrefix(market, id);
    if (!key.startsWith(prefix) || key.slice(prefix.length).includes('/')) {
      throw error('catalog.errors.image');
    }
    const object = await this.storage.head(key);
    if (!object || !isImageType(object.contentType) || object.size > MAX_CATALOG_IMAGE_BYTES) {
      throw error('catalog.errors.image');
    }
    const { poster, icon } = await render(await this.storage.get(key, MAX_CATALOG_IMAGE_BYTES));
    const imageKey = `public/catalog/${randomUUID()}`;
    await Promise.all([
      this.storage.put(`${imageKey}/poster.webp`, poster, 'image/webp', CACHE),
      this.storage.put(`${imageKey}/icon.webp`, icon, 'image/webp', CACHE),
    ]);
    await this.write(market, kind, id, imageKey, actor, meta);
    await this.storage.delete(key);
    return catalogImageUrls(this.storage, imageKey);
  }

  /** Afişi kaldırır: kendi çizimimiz geri gelir. */
  async removeImage(
    market: Market,
    kind: CatalogImageKind,
    id: string,
    actor: AuthUser,
    meta: RequestMeta,
  ): Promise<void> {
    await this.assertRecord(market, kind, id);
    await this.write(market, kind, id, null, actor, meta);
  }

  private async write(
    market: Market,
    kind: CatalogImageKind,
    id: string,
    imageKey: string | null,
    actor: AuthUser,
    meta: RequestMeta,
  ): Promise<void> {
    await this.databases.db(market).$transaction(async (tx) => {
      const data = { where: { id }, data: { imageKey } };
      if (kind === 'options') await tx.attributeOption.update(data);
      else await tx.category.update(data);
      const metadata: Prisma.InputJsonObject = {
        kind,
        imageKey,
        // Personelin kaydı kendi marketinde; başka markette işlem yaptıysa o da yazılır.
        ...(actor.market !== market ? { actorMarket: actor.market } : {}),
      };
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.catalogImageChanged,
        actorId: actor.userId,
        targetId: id,
        meta,
        metadata,
      });
    });
    this.catalog.invalidate(market);
  }

  private async assertRecord(market: Market, kind: CatalogImageKind, id: string): Promise<void> {
    const db = this.databases.db(market);
    const query = { where: { id }, select: { archivedAt: true } } as const;
    const row = !UUID.test(id)
      ? null
      : kind === 'options'
        ? await db.attributeOption.findUnique(query)
        : await db.category.findUnique(query);
    if (row && !row.archivedAt) return;
    throw error(
      kind === 'options' ? 'catalog.errors.optionNotFound' : 'catalog.errors.categoryNotFound',
      HttpStatus.NOT_FOUND,
    );
  }
}

function isImageType(type: string): type is CatalogImageType {
  return Object.hasOwn(CATALOG_IMAGE_TYPES, type);
}

function uploadPrefix(market: Market, id: string): string {
  return `uploads/catalog/${market.toLowerCase()}/${id}/`;
}

async function render(bytes: Uint8Array): Promise<{ poster: Uint8Array; icon: Uint8Array }> {
  const source = () => sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS }).autoOrient();
  let metadata: Awaited<ReturnType<ReturnType<typeof sharp>['metadata']>>;
  try {
    metadata = await source().metadata();
  } catch {
    throw error('catalog.errors.image');
  }
  if (!['jpeg', 'png', 'webp'].includes(metadata.format ?? '')) {
    throw error('catalog.errors.image');
  }
  // Yan çekilmiş (EXIF) fotoğrafta görünen en ve boy sayılır.
  const { width, height } = metadata.autoOrient;
  if (width < POSTER.width || height < POSTER.height) throw error('catalog.errors.imageSize');
  try {
    const poster = await source()
      .resize({ ...POSTER, fit: 'cover' })
      .webp({ quality: WEBP_QUALITY })
      .toBuffer();
    const icon = await source()
      .resize({ ...ICON, fit: 'cover', position: 'attention' })
      .webp({ quality: WEBP_QUALITY })
      .toBuffer();
    return { poster: new Uint8Array(poster), icon: new Uint8Array(icon) };
  } catch {
    throw error('catalog.errors.image');
  }
}
