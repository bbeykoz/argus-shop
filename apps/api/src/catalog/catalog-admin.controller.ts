import type { Market } from '@argus/types';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import type { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { RequireStaff } from '../staff/staff.guard.js';
import { CatalogAdminService } from './catalog-admin.service.js';
import {
  attributeCreateSchema,
  attributeUpdateSchema,
  categoryCreateSchema,
  categoryUpdateSchema,
  optionCreateSchema,
  optionImportSchema,
  optionUpdateSchema,
  syncSchema,
} from './catalog.schemas.js';

/** `:market` StaffGuard'da doğrulanır (tr, bg). */
const market = (value: string) => value.toUpperCase() as Market;

/** Katalog yönetimi: CATALOG_ADMIN (veya ADMIN), 2FA'lı oturum, marketi yönetme yetkisi. */
@RequireStaff('CATALOG_ADMIN')
@Controller('v1/admin/:market/catalog')
export class CatalogAdminController {
  constructor(private readonly admin: CatalogAdminService) {}

  @Get('categories')
  categories(@Param('market') m: string) {
    return this.admin.listCategories(market(m));
  }

  @Post('categories')
  createCategory(
    @Param('market') m: string,
    @Body(new ZodBodyPipe(categoryCreateSchema)) body: z.output<typeof categoryCreateSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.admin.createCategory(market(m), body, user, meta);
  }

  @Patch('categories/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async updateCategory(
    @Param('market') m: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(categoryUpdateSchema)) body: z.output<typeof categoryUpdateSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    await this.admin.updateCategory(market(m), id, body, user, meta);
  }

  @Delete('categories/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async archiveCategory(
    @Param('market') m: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    await this.admin.archiveCategory(market(m), id, user, meta);
  }

  /** Alt ağacı diğer markete kopyalar; hedef marketi de yönetme yetkisi gerekir. */
  @Post('categories/:id/sync')
  @HttpCode(HttpStatus.OK)
  sync(
    @Param('market') m: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(syncSchema)) body: z.output<typeof syncSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.admin.syncToMarket(market(m), id, body.targetMarket, user, meta);
  }

  @Get('categories/:id/attributes')
  attributes(@Param('market') m: string, @Param('id') id: string) {
    return this.admin.listAttributes(market(m), id);
  }

  @Post('categories/:id/attributes')
  createAttribute(
    @Param('market') m: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(attributeCreateSchema)) body: z.output<typeof attributeCreateSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.admin.createAttribute(market(m), id, body, user, meta);
  }

  @Patch('attributes/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async updateAttribute(
    @Param('market') m: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(attributeUpdateSchema)) body: z.output<typeof attributeUpdateSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    await this.admin.updateAttribute(market(m), id, body, user, meta);
  }

  @Delete('attributes/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async archiveAttribute(
    @Param('market') m: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    await this.admin.archiveAttribute(market(m), id, user, meta);
  }

  @Get('attributes/:id/options')
  options(
    @Param('market') m: string,
    @Param('id') id: string,
    @Query('parent') parent: string | undefined,
  ) {
    return this.admin.listOptions(market(m), id, typeof parent === 'string' ? parent : undefined);
  }

  @Post('attributes/:id/options')
  @HttpCode(HttpStatus.CREATED)
  async createOption(
    @Param('market') m: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(optionCreateSchema)) body: z.output<typeof optionCreateSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    await this.admin.createOption(market(m), id, body, user, meta);
  }

  /** CSV: `value,parent,tr,bg,en` (ör. marka/model listesi). */
  @Post('attributes/:id/options/import')
  @HttpCode(HttpStatus.OK)
  importOptions(
    @Param('market') m: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(optionImportSchema)) body: z.output<typeof optionImportSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.admin.importOptions(market(m), id, body.csv, user, meta);
  }

  @Patch('options/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async updateOption(
    @Param('market') m: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(optionUpdateSchema)) body: z.output<typeof optionUpdateSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    await this.admin.updateOption(market(m), id, body, user, meta);
  }
}
