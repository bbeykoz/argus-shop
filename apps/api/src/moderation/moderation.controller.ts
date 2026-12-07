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
import { ModerationRulesService } from './moderation-rules.service.js';
import {
  ruleCreateSchema,
  ruleQuerySchema,
  ruleTestSchema,
  ruleUpdateSchema,
} from './moderation.schemas.js';

const market = (value: string) => value.toUpperCase() as Market;

/** Yasaklı/şüpheli içerik kuralları (ADR-0014): yalnızca ADMIN, market bazlı. */
@RequireStaff('ADMIN')
@Controller('v1/admin/:market/moderation/rules')
export class ModerationController {
  constructor(private readonly rules: ModerationRulesService) {}

  @Get()
  list(@Param('market') m: string, @Query() query: Record<string, unknown>) {
    const parsed = ruleQuerySchema.safeParse(query);
    return this.rules.list(market(m), parsed.success ? parsed.data : {});
  }

  @Post()
  create(
    @Param('market') m: string,
    @Body(new ZodBodyPipe(ruleCreateSchema)) body: z.output<typeof ruleCreateSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.rules.create(market(m), body, user, meta);
  }

  /** Kuralları bir metin üzerinde dener (metin kaydedilmez). */
  @Post('test')
  @HttpCode(HttpStatus.OK)
  test(
    @Param('market') m: string,
    @Body(new ZodBodyPipe(ruleTestSchema)) body: z.output<typeof ruleTestSchema>,
  ) {
    return this.rules.test(market(m), body.text, body.locale);
  }

  @Patch(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async update(
    @Param('market') m: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(ruleUpdateSchema)) body: z.output<typeof ruleUpdateSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    await this.rules.update(market(m), id, body, user, meta);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Param('market') m: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    await this.rules.remove(market(m), id, user, meta);
  }
}
