import { Controller, Get, HttpStatus, Query } from '@nestjs/common';
import { Public } from '../auth/decorators.js';
import { AppException } from '../common/app.exception.js';
import { UUID } from '../catalog/catalog.service.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { PlacesService } from './places.service.js';

/** Adres seçici: `?parent=` verilmezse il / област listesi. */
@Public()
@Controller('v1/places')
export class PlacesController {
  constructor(private readonly places: PlacesService) {}

  @Get()
  children(@Ctx() ctx: RequestContext, @Query('parent') parent: string | undefined) {
    if (parent !== undefined && (typeof parent !== 'string' || !UUID.test(parent))) {
      throw new AppException('listing.errors.placeNotFound', HttpStatus.NOT_FOUND);
    }
    return this.places.children(ctx.market, ctx.locale, parent);
  }
}
