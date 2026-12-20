import { Controller, Get, HttpStatus, Param, Query } from '@nestjs/common';
import { Public } from '../auth/decorators.js';
import { AppException } from '../common/app.exception.js';
import { UUID } from '../catalog/catalog.service.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { PlacesService } from './places.service.js';
import { CachePublic } from '../common/cache-control.js';

const notFound = () => new AppException('listing.errors.placeNotFound', HttpStatus.NOT_FOUND);

/** Adres seçici: `?parent=` verilmezse il / област listesi; bir birimin kökten yolu. */
@Public()
@CachePublic('places')
@Controller('v1/places')
export class PlacesController {
  constructor(private readonly places: PlacesService) {}

  @Get()
  children(@Ctx() ctx: RequestContext, @Query('parent') parent: string | undefined) {
    if (parent !== undefined && (typeof parent !== 'string' || !UUID.test(parent))) {
      throw notFound();
    }
    return this.places.children(ctx.market, ctx.locale, parent);
  }

  /** Birim ve üstleri, kökten (arama sayfasında il ve ilçe seçicisi). */
  @Get(':id/chain')
  chain(@Ctx() ctx: RequestContext, @Param('id') id: string) {
    if (!UUID.test(id)) throw notFound();
    return this.places.chain(ctx.market, ctx.locale, id);
  }
}
