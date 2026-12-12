import { AD_FORMAT_NAMES, AD_SLOTS, type AdFormat, type AdSlot } from '@argus/config';
import type { Market } from '@argus/types';
import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, Public } from '../auth/decorators.js';
import { AppException } from '../common/app.exception.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { RequireStaff } from '../staff/staff.guard.js';
import {
  AD_IMAGE_TYPES,
  AdsAdminService,
  type AdImageType,
  type CampaignInput,
} from './ads-admin.service.js';
import { AdsService, MAX_SLOTS_PER_REQUEST, parseSlots } from './ads.service.js';

const marketOf = (value: string) => value.toUpperCase() as Market;
const pageOf = (value: unknown) => {
  const number = typeof value === 'string' ? Number(value) : 0;
  return Number.isInteger(number) && number >= 0 && number < 1000 ? number : 0;
};
const STATUSES = ['DRAFT', 'ACTIVE', 'PAUSED', 'ARCHIVED'] as const;
const statusOf = (value: unknown) =>
  STATUSES.includes(value as (typeof STATUSES)[number])
    ? (value as (typeof STATUSES)[number])
    : null;
const token = z.string().min(20).max(500);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => (value ? value : null));

export const impressionsSchema = z.strictObject({
  tokens: z.array(token).min(1).max(MAX_SLOTS_PER_REQUEST),
});
export const clickSchema = z.strictObject({ token });

export const campaignSchema = z
  .strictObject({
    name: z.string().trim().min(2).max(120),
    advertiser: z.string().trim().min(2).max(200),
    payer: optionalText(200),
    contractRef: optionalText(100),
    startDay: z.iso.date(),
    endDay: z.iso.date(),
    weight: z.number().int().min(1).max(100),
    impressionCap: z.number().int().min(1).max(2_000_000_000).nullish(),
    slots: z
      .array(z.enum(AD_SLOTS as unknown as [AdSlot, ...AdSlot[]]))
      .min(1)
      .max(AD_SLOTS.length),
    categoryKeys: z.array(z.string().trim().min(1).max(100)).max(50).default([]),
    locales: z.array(z.string().min(2).max(5)).max(3).default([]),
  })
  .refine((input) => input.endDay >= input.startDay, { path: ['endDay'], message: 'period' });

export const statusSchema = z.strictObject({ status: z.enum(['ACTIVE', 'PAUSED', 'ARCHIVED']) });

export const uploadSchema = z.strictObject({
  contentType: z.enum(Object.keys(AD_IMAGE_TYPES) as [AdImageType, ...AdImageType[]]),
  size: z.number().int().positive(),
});

export const creativeSchema = z.strictObject({
  key: z.string().min(10).max(300),
  format: z.enum(AD_FORMAT_NAMES as [AdFormat, ...AdFormat[]]),
  locale: z.string().min(2).max(5).nullish(),
  alt: z.string().trim().min(2).max(200),
  targetUrl: z.string().trim().min(10).max(2000),
});

/**
 * Doğrudan reklamların sunumu ve sayımı (Faz 8g, ADR-0059): giriş gerektirmez. Seçim rastgele
 * olduğu için yanıt önbelleğe alınmaz.
 */
@Public()
@Controller('v1/ads')
export class AdsController {
  constructor(private readonly ads: AdsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  serve(
    @Ctx() ctx: RequestContext,
    @Query('slots') slots: unknown,
    @Query('category') category: unknown,
  ) {
    return this.ads.serve(
      ctx,
      parseSlots(slots),
      typeof category === 'string' && category.length <= 40 ? category : null,
    );
  }

  @Post('impressions')
  @HttpCode(HttpStatus.ACCEPTED)
  impressions(
    @Ctx() ctx: RequestContext,
    @Body(new ZodBodyPipe(impressionsSchema)) body: z.output<typeof impressionsSchema>,
    @Meta() meta: RequestMeta,
  ) {
    return this.ads.impressions(ctx, body.tokens, meta);
  }

  @Post('clicks')
  @HttpCode(HttpStatus.OK)
  async click(
    @Ctx() ctx: RequestContext,
    @Body(new ZodBodyPipe(clickSchema)) body: z.output<typeof clickSchema>,
    @Meta() meta: RequestMeta,
  ) {
    const result = await this.ads.click(ctx, body.token, meta);
    if (!result) throw new AppException('common.errors.notFound', HttpStatus.NOT_FOUND);
    return result;
  }
}

/** Kampanya yönetimi (yönetici). Raporlar finans raporlarında (`ADS`). */
@RequireStaff('ADMIN')
@Controller('v1/admin/:market/ads')
export class AdsAdminController {
  constructor(private readonly ads: AdsAdminService) {}

  @Get('options')
  options(@Param('market') market: string) {
    return this.ads.options(marketOf(market));
  }

  @Get('campaigns')
  list(
    @Param('market') market: string,
    @Query('status') status: unknown,
    @Query('page') page: unknown,
  ) {
    return this.ads.list(marketOf(market), statusOf(status), pageOf(page));
  }

  @Post('campaigns')
  create(
    @Param('market') market: string,
    @Body(new ZodBodyPipe(campaignSchema)) body: CampaignInput,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.ads.create(marketOf(market), body, user, meta);
  }

  @Get('campaigns/:id')
  detail(@Param('market') market: string, @Param('id') id: string) {
    return this.ads.detail(marketOf(market), id);
  }

  @Put('campaigns/:id')
  update(
    @Param('market') market: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(campaignSchema)) body: CampaignInput,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.ads.update(marketOf(market), id, body, user, meta);
  }

  @Post('campaigns/:id/status')
  @HttpCode(HttpStatus.OK)
  status(
    @Param('market') market: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(statusSchema)) body: z.output<typeof statusSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.ads.setStatus(marketOf(market), id, body.status, user, meta);
  }

  @Post('campaigns/:id/creatives/upload-url')
  upload(
    @Param('market') market: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(uploadSchema)) body: z.output<typeof uploadSchema>,
  ) {
    return this.ads.createUpload(marketOf(market), id, body.contentType, body.size);
  }

  @Post('campaigns/:id/creatives')
  addCreative(
    @Param('market') market: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(creativeSchema)) body: z.output<typeof creativeSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.ads.addCreative(marketOf(market), id, body, user, meta);
  }

  @Delete('campaigns/:id/creatives/:creativeId')
  removeCreative(
    @Param('market') market: string,
    @Param('id') id: string,
    @Param('creativeId') creativeId: string,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.ads.removeCreative(marketOf(market), id, creativeId, user, meta);
  }

  @Get('campaigns/:id/stats')
  stats(@Param('market') market: string, @Param('id') id: string) {
    return this.ads.stats(marketOf(market), id);
  }
}
