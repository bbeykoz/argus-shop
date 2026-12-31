import { Body, Controller, Delete, Get, Put } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { HolidayService } from './holiday.service.js';

const holidaySchema = z.strictObject({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });

/** Satıcının tatil modu (ADR-0136). Mağaza çalışanı kullanamaz: yalnızca hesabın sahibi. */
@Controller('v1/me/holiday')
export class HolidayController {
  constructor(private readonly holidays: HolidayService) {}

  @Get()
  get(@CurrentUser() user: AuthUser) {
    return this.holidays.get(user);
  }

  @Put()
  start(
    @CurrentUser() user: AuthUser,
    @Body(new ZodBodyPipe(holidaySchema)) body: z.output<typeof holidaySchema>,
    @Meta() meta: RequestMeta,
  ) {
    return this.holidays.start(user, body.day, meta);
  }

  @Delete()
  stop(@CurrentUser() user: AuthUser, @Meta() meta: RequestMeta) {
    return this.holidays.stop(user, meta);
  }
}
