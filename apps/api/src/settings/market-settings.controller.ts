import { marketSchema, type Market } from '@argus/types';
import { Body, Controller, Get, HttpStatus, Param, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, Public } from '../auth/decorators.js';
import { AppException } from '../common/app.exception.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { RequireStaff } from '../staff/staff.guard.js';
import { MarketSettingsService } from './market-settings.service.js';
import { CachePublic } from '../common/cache-control.js';

const marketOf = (value: string) => value.toUpperCase() as Market;

const writeShape = {
  version: z.number().int().min(0),
  reason: z.string().trim().min(3).max(500),
};
export const settingSaveSchema = z.strictObject({ ...writeShape, value: z.unknown() });
export const settingWriteSchema = z.strictObject(writeShape);

/**
 * Herkese açık market ayarı farkları (Faz 8l, ADR-0064): web ve yönetim paneli sunucuları dosya
 * varsayılanlarına uygular. Dolandırıcılık ve yaptırım bölümleri verilmez.
 */
@Public()
@CachePublic('settings')
@Controller('v1/markets/:market/settings')
export class MarketSettingsController {
  constructor(private readonly settings: MarketSettingsService) {}

  @Get()
  overrides(@Param('market') market: string) {
    const parsed = marketSchema.safeParse(market.toUpperCase());
    if (!parsed.success) throw new AppException('common.errors.notFound', HttpStatus.NOT_FOUND);
    return this.settings.publicOverrides(parsed.data);
  }
}

/** Market ayarları yönetimi: yalnızca ADMIN; gerekçe zorunlu, geçmiş ve denetim kaydı tutulur. */
@RequireStaff('ADMIN')
@Controller('v1/admin/:market/settings')
export class MarketSettingsAdminController {
  constructor(private readonly settings: MarketSettingsService) {}

  @Get()
  view(@Param('market') market: string) {
    return this.settings.adminView(marketOf(market));
  }

  @Get('history')
  history(@Param('market') market: string, @Query('section') section: unknown) {
    return this.settings.history(
      marketOf(market),
      typeof section === 'string' && section ? section : undefined,
    );
  }

  @Put(':section')
  save(
    @Param('market') market: string,
    @Param('section') section: string,
    @Body(new ZodBodyPipe(settingSaveSchema)) body: z.output<typeof settingSaveSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.settings.save(marketOf(market), user, section, body, meta);
  }

  @Post(':section/reset')
  reset(
    @Param('market') market: string,
    @Param('section') section: string,
    @Body(new ZodBodyPipe(settingWriteSchema)) body: z.output<typeof settingWriteSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.settings.reset(marketOf(market), user, section, body, meta);
  }

  @Post('changes/:id/revert')
  revert(
    @Param('market') market: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(settingWriteSchema)) body: z.output<typeof settingWriteSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.settings.revert(marketOf(market), user, id, body, meta);
  }
}
