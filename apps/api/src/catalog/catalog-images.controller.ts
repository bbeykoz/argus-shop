import type { Market } from '@argus/types';
import { Body, Controller, Delete, HttpCode, HttpStatus, Param, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators.js';
import { AppException } from '../common/app.exception.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { RequireStaff } from '../staff/staff.guard.js';
import {
  CATALOG_IMAGE_KINDS,
  CATALOG_IMAGE_TYPES,
  CatalogImagesService,
  type CatalogImageKind,
  type CatalogImageType,
} from './catalog-images.service.js';

export const catalogUploadSchema = z.strictObject({
  contentType: z.enum(
    Object.keys(CATALOG_IMAGE_TYPES) as [CatalogImageType, ...CatalogImageType[]],
  ),
  size: z.int().positive(),
});
export const catalogImageSchema = z.strictObject({ key: z.string().min(10).max(300) });

/** `:market` StaffGuard'da doğrulanır (tr, bg). */
const market = (value: string) => value.toUpperCase() as Market;

function kindOf(value: string): CatalogImageKind {
  const kind = CATALOG_IMAGE_KINDS.find((k) => k === value);
  if (!kind) throw new AppException('common.errors.notFound', HttpStatus.NOT_FOUND);
  return kind;
}

/** Oyun ve kategori afişleri: `options/:id/image`, `categories/:id/image` (giydirme e1). */
@RequireStaff('CATALOG_ADMIN')
@Controller('v1/admin/:market/catalog/:kind/:id/image')
export class CatalogImagesController {
  constructor(private readonly images: CatalogImagesService) {}

  @Post('upload-url')
  @HttpCode(HttpStatus.OK)
  async upload(
    @Param('market') m: string,
    @Param('kind') kind: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(catalogUploadSchema)) body: z.output<typeof catalogUploadSchema>,
  ) {
    return this.images.createUpload(market(m), kindOf(kind), id, body.contentType, body.size);
  }

  @Put()
  async set(
    @Param('market') m: string,
    @Param('kind') kind: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(catalogImageSchema)) body: z.output<typeof catalogImageSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.images.setImage(market(m), kindOf(kind), id, body.key, user, meta);
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Param('market') m: string,
    @Param('kind') kind: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    await this.images.removeImage(market(m), kindOf(kind), id, user, meta);
  }
}
