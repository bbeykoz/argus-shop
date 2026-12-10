import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { AuthThrottle, CurrentUser } from '../auth/decorators.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { PhoneService } from './phone.service.js';
import { AllowSuspended } from '../penalties/account-standing.guard.js';

const sendSchema = z.strictObject({ phone: z.string().trim().min(5).max(32) });
const verifySchema = z.strictObject({ code: z.string().regex(/^\d{6}$/) });

@AuthThrottle()
@AllowSuspended()
@Controller('v1/me/phone')
export class PhoneController {
  constructor(private readonly phones: PhoneService) {}

  /** Numaraya SMS ile 6 haneli kod gönderir. */
  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  send(
    @CurrentUser() user: AuthUser,
    @Body(new ZodBodyPipe(sendSchema)) body: z.output<typeof sendSchema>,
    @Meta() meta: RequestMeta,
  ) {
    return this.phones.sendCode(user, body.phone, meta);
  }

  @Post('verify')
  @HttpCode(HttpStatus.NO_CONTENT)
  async verify(
    @CurrentUser() user: AuthUser,
    @Body(new ZodBodyPipe(verifySchema)) body: z.output<typeof verifySchema>,
    @Meta() meta: RequestMeta,
  ) {
    await this.phones.confirm(user, body.code, meta);
  }
}
