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
} from '@nestjs/common';
import type { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { savedSearchCreateSchema, savedSearchUpdateSchema } from './saved-searches.schemas.js';
import { SavedSearchesService } from './saved-searches.service.js';

@Controller('v1/me/saved-searches')
export class SavedSearchesController {
  constructor(private readonly searches: SavedSearchesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Ctx() ctx: RequestContext) {
    return this.searches.list(user, ctx.locale);
  }

  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodBodyPipe(savedSearchCreateSchema)) body: z.output<typeof savedSearchCreateSchema>,
  ) {
    return this.searches.create(user, body);
  }

  @Patch(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(savedSearchUpdateSchema)) body: z.output<typeof savedSearchUpdateSchema>,
  ) {
    await this.searches.update(user, id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    await this.searches.remove(user, id);
  }
}
