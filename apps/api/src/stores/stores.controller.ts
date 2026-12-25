import type { Market } from '@argus/types';
import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { AuthThrottle, CurrentUser, Public } from '../auth/decorators.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { RequireKycLevel } from '../kyc/require-kyc.guard.js';
import { Restrictable } from '../penalties/account-standing.guard.js';
import { RequireStaff } from '../staff/staff.guard.js';
import { AVATAR_TYPES } from '../users/users.service.js';
import { StoreFollowsService } from './store-follows.service.js';
import { StoreMembersService } from './store-members.service.js';
import { StoreSubscriptionsService } from './store-subscriptions.service.js';
import { StoresService, type StoreImage } from './stores.service.js';
import { CachePublic } from '../common/cache-control.js';

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => (value ? value : null));

export const storeSchema = z.strictObject({
  slug: z.string().trim().toLowerCase().min(3).max(40),
  name: z.string().trim().min(2).max(80),
  about: optionalText(1000),
  city: optionalText(100),
});

const imageUploadSchema = z.strictObject({
  contentType: z.enum(Object.keys(AVATAR_TYPES) as [keyof typeof AVATAR_TYPES]),
  size: z.number().int().positive(),
});
const imageSchema = z.strictObject({ key: z.string().min(1).max(200) });

export const storePurchaseSchema = z.strictObject({
  plan: z.string().min(1).max(40),
  months: z.number().int().min(1).max(24),
  method: z.enum(['CARD', 'WALLET']),
  expectedPriceMinor: z.number().int().positive(),
});
const autoRenewSchema = z.strictObject({ autoRenew: z.boolean() });

export const extendSchema = z.strictObject({
  days: z.number().int().min(1).max(365),
  note: z.string().trim().min(10).max(500),
});
export const cancelSchema = z.strictObject({ note: z.string().trim().min(10).max(500) });

const IMAGES = ['logo', 'cover'] as const;
const FEATURED_DEFAULT = 12;
const FEATURED_MAX = 24;
const imageOf = (value: string): StoreImage => IMAGES.find((image) => image === value) ?? 'logo';
const marketOf = (value: string) => value.toUpperCase() as Market;
const pageOf = (value: unknown) => {
  const number = typeof value === 'string' ? Number(value) : 0;
  return Number.isInteger(number) && number >= 0 && number < 1000 ? number : 0;
};
const STATUSES = ['PENDING', 'PAID', 'FAILED'] as const;
const statusOf = (value: unknown) => STATUSES.find((s) => s === value);
const periodOf = (value: unknown) =>
  typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? value : undefined;

/**
 * Mağazam (Faz 8f, ADR-0057). Okuma herkese (kurumsal başvuru durumu gösterilir); vitrin ve
 * abonelik onaylı kurumsal satıcıya (KYC 3). Kısıtlı hesap vitrin değiştiremez, plan alamaz.
 */
@Controller('v1/me/store')
export class MyStoreController {
  constructor(
    private readonly stores: StoresService,
    private readonly subscriptions: StoreSubscriptionsService,
  ) {}

  @Get()
  mine(@CurrentUser() user: AuthUser) {
    return this.stores.mine(user);
  }

  @Put()
  @RequireKycLevel(3)
  @Restrictable()
  save(
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
    @Body(new ZodBodyPipe(storeSchema)) body: z.output<typeof storeSchema>,
  ) {
    return this.stores.save(user, body, meta);
  }

  @Post(':image/upload-url')
  @HttpCode(HttpStatus.OK)
  @RequireKycLevel(3)
  @Restrictable()
  uploadUrl(
    @CurrentUser() user: AuthUser,
    @Param('image') image: string,
    @Body(new ZodBodyPipe(imageUploadSchema)) body: z.output<typeof imageUploadSchema>,
  ) {
    return this.stores.createImageUpload(user, imageOf(image), body.contentType, body.size);
  }

  @Put(':image')
  @RequireKycLevel(3)
  @Restrictable()
  setImage(
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
    @Param('image') image: string,
    @Body(new ZodBodyPipe(imageSchema)) body: z.output<typeof imageSchema>,
  ) {
    return this.stores.setImage(user, imageOf(image), body.key, meta);
  }

  @Delete(':image')
  @RequireKycLevel(3)
  removeImage(
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
    @Param('image') image: string,
  ) {
    return this.stores.setImage(user, imageOf(image), null, meta);
  }

  @Post('subscriptions')
  @HttpCode(HttpStatus.OK)
  @RequireKycLevel(3)
  @Restrictable()
  purchase(
    @CurrentUser() user: AuthUser,
    @Ctx() ctx: RequestContext,
    @Meta() meta: RequestMeta,
    @Headers('idempotency-key') key: string | undefined,
    @Body(new ZodBodyPipe(storePurchaseSchema)) body: z.output<typeof storePurchaseSchema>,
  ) {
    return this.subscriptions.purchase(user, key, body, { locale: ctx.locale, ip: meta.ip });
  }

  @Patch('subscriptions/:plan')
  setAutoRenew(
    @CurrentUser() user: AuthUser,
    @Param('plan') plan: string,
    @Body(new ZodBodyPipe(autoRenewSchema)) body: z.output<typeof autoRenewSchema>,
  ) {
    return this.subscriptions.setAutoRenew(user, plan, body.autoRenew);
  }
}

const joinSchema = z.strictObject({ code: z.string().trim().min(12).max(20) });

/**
 * Mağaza ekibi (Faz 8f, ADR-0058): sahip davet kodu üretir, daveti geri alır, çalışanı çıkarır
 * ve çalışanların mağaza adına işlemlerini görür. Yalnızca sahip; mağaza adına kullanılamaz.
 */
@Controller('v1/me/store/team')
export class StoreTeamController {
  constructor(private readonly members: StoreMembersService) {}

  @Get()
  team(@CurrentUser() user: AuthUser) {
    return this.members.team(user);
  }

  @Post('invites')
  @RequireKycLevel(3)
  @Restrictable()
  invite(@CurrentUser() user: AuthUser, @Meta() meta: RequestMeta) {
    return this.members.invite(user, meta);
  }

  @Delete('invites/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async revoke(@CurrentUser() user: AuthUser, @Meta() meta: RequestMeta, @Param('id') id: string) {
    await this.members.revokeInvite(user, id, meta);
  }

  @Delete('members/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentUser() user: AuthUser, @Meta() meta: RequestMeta, @Param('id') id: string) {
    await this.members.remove(user, id, meta);
  }

  @Get('activity')
  activity(@CurrentUser() user: AuthUser, @Query('page') page: unknown) {
    return this.members.activity(user, pageOf(page));
  }
}

/** Çalışanın üyelikleri: kodla katılma, mağaza listesi, ayrılma. */
@Controller('v1/me/store-memberships')
export class StoreMembershipsController {
  constructor(private readonly members: StoreMembersService) {}

  @Get()
  memberships(@CurrentUser() user: AuthUser) {
    return this.members.memberships(user);
  }

  @Post('join')
  @HttpCode(HttpStatus.OK)
  @AuthThrottle()
  @RequireKycLevel(1)
  @Restrictable()
  join(
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
    @Body(new ZodBodyPipe(joinSchema)) body: z.output<typeof joinSchema>,
  ) {
    return this.members.join(user, body.code, meta);
  }

  @Delete(':owner')
  @HttpCode(HttpStatus.NO_CONTENT)
  async leave(
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
    @Param('owner') owner: string,
  ) {
    await this.members.leave(user, owner, meta);
  }
}

/** Herkese açık mağaza sayfası; market istek bağlamından. */
@Public()
@CachePublic('listing')
@Controller('v1/stores')
export class PublicStoresController {
  constructor(private readonly stores: StoresService) {}

  /** Öne çıkan mağazalar (giydirme d1): `?size=` 1–24, varsayılan 12. */
  @Get()
  featured(@Ctx() ctx: RequestContext, @Query('size') size: unknown) {
    const number = typeof size === 'string' ? Number(size) : FEATURED_DEFAULT;
    return this.stores.featured(
      ctx.market,
      Number.isInteger(number) && number >= 1 && number <= FEATURED_MAX ? number : FEATURED_DEFAULT,
    );
  }

  @Get(':slug')
  store(@Ctx() ctx: RequestContext, @Param('slug') slug: string) {
    return this.stores.publicStore(ctx.market, slug);
  }
}

/** Mağaza takibi (giydirme d1, ADR-0099): takip, bırakma ve durum; kimlikli, önbelleksiz. */
@Controller('v1/stores/:slug/follow')
export class StoreFollowController {
  constructor(private readonly follows: StoreFollowsService) {}

  @Get()
  status(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    return this.follows.status(user, slug);
  }

  @Put()
  @HttpCode(HttpStatus.NO_CONTENT)
  async follow(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    await this.follows.follow(user, slug);
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  async unfollow(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    await this.follows.unfollow(user, slug);
  }
}

/** Takip ettiğim mağazalar. */
@Controller('v1/me/followed-stores')
export class FollowedStoresController {
  constructor(private readonly follows: StoreFollowsService) {}

  @Get()
  mine(@CurrentUser() user: AuthUser) {
    return this.follows.mine(user);
  }
}

/** Finans ekibinin abonelik ekranı: abonelikler, satışlar, gerekçeli uzatma ve iptal. */
@RequireStaff('FINANCE')
@Controller('v1/admin/:market/stores')
export class AdminStoresController {
  constructor(private readonly subscriptions: StoreSubscriptionsService) {}

  @Get('subscriptions')
  list(
    @Param('market') market: string,
    @Query('state') state: unknown,
    @Query('page') page: unknown,
  ) {
    return this.subscriptions.list(marketOf(market), {
      state: state === 'ended' ? 'ended' : 'active',
      page: pageOf(page),
    });
  }

  @Get('purchases')
  purchases(
    @Param('market') market: string,
    @Query('period') period: unknown,
    @Query('status') status: unknown,
    @Query('page') page: unknown,
  ) {
    return this.subscriptions.purchases(marketOf(market), {
      period: periodOf(period),
      status: statusOf(status),
      page: pageOf(page),
    });
  }

  @Post('subscriptions/:id/extend')
  @HttpCode(HttpStatus.OK)
  extend(
    @Param('market') market: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(extendSchema)) body: z.output<typeof extendSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.subscriptions.extend(marketOf(market), id, body.days, body.note, user, meta);
  }

  @Post('subscriptions/:id/cancel')
  @HttpCode(HttpStatus.OK)
  cancel(
    @Param('market') market: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(cancelSchema)) body: z.output<typeof cancelSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.subscriptions.cancel(marketOf(market), id, body.note, user, meta);
  }
}
