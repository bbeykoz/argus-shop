import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { savedAddressSchema, type SavedAddressInput } from './addresses.schemas.js';
import { AddressesService } from './addresses.service.js';

@Controller('v1/me/addresses')
export class AddressesController {
  constructor(private readonly addresses: AddressesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Ctx() ctx: RequestContext) {
    return this.addresses.list(user, ctx.locale);
  }

  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Ctx() ctx: RequestContext,
    @Body(new ZodBodyPipe(savedAddressSchema)) body: SavedAddressInput,
  ) {
    return this.addresses.create(user, ctx.locale, body);
  }

  @Put(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Ctx() ctx: RequestContext,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(savedAddressSchema)) body: SavedAddressInput,
  ) {
    return this.addresses.update(user, ctx.locale, id, body);
  }

  @Post(':id/default')
  @HttpCode(HttpStatus.NO_CONTENT)
  async makeDefault(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    await this.addresses.makeDefault(user, id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    await this.addresses.remove(user, id);
  }
}
