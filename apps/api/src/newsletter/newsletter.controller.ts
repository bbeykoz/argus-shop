import { LOCALES, type Locale, type Market } from '@argus/types';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, Public } from '../auth/decorators.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { RequireStaff } from '../staff/staff.guard.js';
import { NewsletterService } from './newsletter.service.js';

const marketOf = (value: string) => value.toUpperCase() as Market;
const unsubscribeSchema = z.strictObject({ token: z.string().min(10).max(120) });
const testSchema = z.strictObject({ locale: z.enum(LOCALES) });
const localeOf = (value: unknown): Locale => LOCALES.find((l) => l === value) ?? 'tr';

/**
 * Bültenden çıkış (rakip 3a, ADR-0122): oturum istemez, e-postadaki anahtar yeter. Sıkı giriş
 * sınırı uygulanmaz: e-posta sağlayıcıları birçok üyenin çıkışını aynı IP'den iletir.
 */
@Controller('v1/newsletter')
export class NewsletterController {
  constructor(private readonly newsletter: NewsletterService) {}

  @Public()
  @Post('unsubscribe')
  @HttpCode(HttpStatus.NO_CONTENT)
  async unsubscribe(
    @Body(new ZodBodyPipe(unsubscribeSchema)) body: z.output<typeof unsubscribeSchema>,
    @Meta() meta: RequestMeta,
  ) {
    await this.newsletter.unsubscribe(body.token, meta);
  }
}

@RequireStaff('ADMIN')
@Controller('v1/admin/:market/newsletter')
export class NewsletterAdminController {
  constructor(private readonly newsletter: NewsletterService) {}

  @Get()
  overview(@Param('market') market: string) {
    return this.newsletter.overview(marketOf(market));
  }

  @Get('preview')
  preview(@Param('market') market: string, @Query('locale') locale: unknown) {
    return this.newsletter.preview(marketOf(market), localeOf(locale));
  }

  @Post('test')
  @HttpCode(HttpStatus.ACCEPTED)
  async test(
    @Param('market') market: string,
    @Body(new ZodBodyPipe(testSchema)) body: z.output<typeof testSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    await this.newsletter.sendTest(marketOf(market), body.locale, user, meta);
    return { status: 'accepted' };
  }
}
