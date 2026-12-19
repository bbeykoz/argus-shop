import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import {
  ListingSuggestionsService,
  SUGGESTION_CONTENT_TYPES,
} from './listing-suggestions.service.js';

const uploadSchema = z.strictObject({
  contentType: z.enum(SUGGESTION_CONTENT_TYPES),
  size: z.int().positive(),
});
const suggestSchema = z.strictObject({ key: z.string().min(1).max(200) });

/** Fotoğraftan ilan önerisi (ADR-0070): önce yükleme adresi, sonra öneri. Oturum ister. */
@Controller('v1/listing-suggestions')
export class ListingSuggestionsController {
  constructor(private readonly suggestions: ListingSuggestionsService) {}

  @Post('upload-url')
  @HttpCode(HttpStatus.OK)
  upload(
    @CurrentUser() user: AuthUser,
    @Body(new ZodBodyPipe(uploadSchema)) body: z.output<typeof uploadSchema>,
  ) {
    return this.suggestions.createUpload(user, body.contentType, body.size);
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  suggest(
    @CurrentUser() user: AuthUser,
    @Ctx() ctx: RequestContext,
    @Body(new ZodBodyPipe(suggestSchema)) body: z.output<typeof suggestSchema>,
  ) {
    return this.suggestions.suggest(user, ctx.locale, body.key);
  }
}
