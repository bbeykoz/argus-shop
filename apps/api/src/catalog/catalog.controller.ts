import { Controller, Get, HttpStatus, Param, Query } from '@nestjs/common';
import { Public } from '../auth/decorators.js';
import { AppException } from '../common/app.exception.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { CatalogService } from './catalog.service.js';
import { CachePublic } from '../common/cache-control.js';

const SLUG = /^[a-z0-9-]{1,120}$/;

/** Herkese açık katalog: ağaç, kategori sayfası ve ilan formunun şeması (dil ve market isteğe göre). */
@Public()
@CachePublic('catalog')
@Controller('v1/categories')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  tree(@Ctx() ctx: RequestContext) {
    return this.catalog.tree(ctx.market, ctx.locale);
  }

  @Get('slug/:slug')
  bySlug(@Ctx() ctx: RequestContext, @Param('slug') slug: string) {
    if (!SLUG.test(slug)) {
      throw new AppException('catalog.errors.categoryNotFound', HttpStatus.NOT_FOUND);
    }
    return this.catalog.bySlug(ctx.market, ctx.locale, slug);
  }

  @Get(':id/attributes')
  schema(@Ctx() ctx: RequestContext, @Param('id') id: string) {
    return this.catalog.publicSchema(ctx.market, ctx.locale, id);
  }

  /** Bağımlı alanın seçenekleri, ör. `/attributes/model/options?parent=renault`. */
  @Get(':id/attributes/:key/options')
  options(
    @Ctx() ctx: RequestContext,
    @Param('id') id: string,
    @Param('key') key: string,
    @Query('parent') parent: string | undefined,
  ) {
    if (typeof parent !== 'string' || parent.length > 100) {
      throw new AppException('catalog.errors.attributeNotFound', HttpStatus.NOT_FOUND);
    }
    return this.catalog.dependentOptions(ctx.market, ctx.locale, id, key, parent);
  }
}
