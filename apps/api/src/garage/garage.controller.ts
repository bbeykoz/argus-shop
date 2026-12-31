import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { garageItemSchema, type GarageItemInput } from './garage.schemas.js';
import { GarageService } from './garage.service.js';

/** Garajım ve Evim (ADR-0141). */
@Controller('v1/me/garage')
export class GarageController {
  constructor(private readonly garage: GarageService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Ctx() ctx: RequestContext) {
    return this.garage.list(user, ctx.locale);
  }

  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodBodyPipe(garageItemSchema)) body: GarageItemInput,
  ) {
    return this.garage.create(user, body);
  }

  @Put(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodBodyPipe(garageItemSchema)) body: GarageItemInput,
  ) {
    return this.garage.update(user, id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.garage.remove(user, id);
  }

  /** Bilgileri dolu ilan taslağı. */
  @Post(':id/listing')
  draft(
    @CurrentUser() user: AuthUser,
    @Ctx() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.garage.draft(user, ctx.locale, id);
  }
}
