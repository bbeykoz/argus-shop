import { LEGAL_DOCUMENT_TYPES, legalTypeFromSlug, localeSchema, type Market } from '@argus/types';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, Public } from '../auth/decorators.js';
import { AppException } from '../common/app.exception.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { RequireStaff } from '../staff/staff.guard.js';
import { LegalService } from './legal.service.js';
import { CachePublic } from '../common/cache-control.js';

const marketOf = (value: string) => value.toUpperCase() as Market;
const VERSION = /^\d{4}-\d{2}-\d{2}(-\d{1,3})?$/;
const typeSchema = z.enum(LEGAL_DOCUMENT_TYPES);

/** Markdown metin: başlık ve gövde; ham HTML istemcide işlenmez (ADR-0066). */
export const legalPublishSchema = z.strictObject({
  type: typeSchema,
  requiresReconsent: z.boolean(),
  texts: z
    .array(
      z.strictObject({
        locale: localeSchema,
        title: z.string().trim().min(3).max(200),
        body: z.string().trim().min(20).max(100_000),
        changeSummary: z.string().trim().max(500).optional(),
      }),
    )
    .min(1)
    .max(3),
});

export const legalAcceptSchema = z.strictObject({
  types: z.array(typeSchema).min(1).max(LEGAL_DOCUMENT_TYPES.length),
});

function typeOf(slug: string) {
  const type = legalTypeFromSlug(slug);
  if (!type) throw new AppException('legal.errors.notFound', HttpStatus.NOT_FOUND);
  return type;
}

/** Herkese açık yasal metinler (Faz 9a, ADR-0066): market ve dil istekten. */
@Public()
@CachePublic('legal')
@Controller('v1/legal')
export class LegalController {
  constructor(private readonly legal: LegalService) {}

  @Get()
  list(@Ctx() ctx: RequestContext) {
    return this.legal.list(ctx.market, ctx.locale);
  }

  @Get(':slug')
  document(
    @Ctx() ctx: RequestContext,
    @Param('slug') slug: string,
    @Query('version') version: unknown,
  ) {
    const wanted = typeof version === 'string' && VERSION.test(version) ? version : undefined;
    return this.legal.document(ctx.market, typeOf(slug), ctx.locale, wanted);
  }
}

/** Yeniden onay: güncel sözleşmenin kabulü. Bekleyenler `/v1/me` yanıtında. */
@Controller('v1/me/legal')
export class LegalConsentController {
  constructor(private readonly legal: LegalService) {}

  @Post('accept')
  @HttpCode(HttpStatus.OK)
  accept(
    @CurrentUser() user: AuthUser,
    @Body(new ZodBodyPipe(legalAcceptSchema)) body: z.output<typeof legalAcceptSchema>,
    @Meta() meta: RequestMeta,
  ) {
    return this.legal.accept(user, body.types, meta);
  }
}

/** Yasal metin yayımı: yalnızca ADMIN; yayımlanan sürüm değişmez, denetim kaydı tutulur. */
@RequireStaff('ADMIN')
@Controller('v1/admin/:market/legal')
export class LegalAdminController {
  constructor(private readonly legal: LegalService) {}

  @Get()
  view(@Param('market') market: string) {
    return this.legal.adminView(marketOf(market));
  }

  @Get(':slug')
  document(@Param('market') market: string, @Param('slug') slug: string) {
    return this.legal.adminDocument(marketOf(market), typeOf(slug));
  }

  @Post()
  publish(
    @Param('market') market: string,
    @Body(new ZodBodyPipe(legalPublishSchema)) body: z.output<typeof legalPublishSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.legal.publish(marketOf(market), user, body, meta);
  }
}
