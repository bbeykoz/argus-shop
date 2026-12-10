import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import type { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { AuthThrottle, CurrentUser } from '../auth/decorators.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { deviceSchema, preferenceSchema } from './notifications.schemas.js';
import { NotificationsService } from './notifications.service.js';
import { NotificationPreferencesService } from './preferences.service.js';
import { AllowSuspended } from '../penalties/account-standing.guard.js';

const text = (value: unknown) => (typeof value === 'string' ? value : undefined);

/** Bildirim merkezi (Faz 4e, ADR-0028): zil listesi, okundu, kanal tercihleri. */
@AllowSuspended()
@Controller('v1/notifications')
export class NotificationsController {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly preferences: NotificationPreferencesService,
  ) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query('before') before: unknown) {
    return this.notifications.list(user, text(before));
  }

  @Get('unread')
  unread(@CurrentUser() user: AuthUser) {
    return this.notifications.unread(user);
  }

  @Post('read-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  async readAll(@CurrentUser() user: AuthUser) {
    await this.notifications.markAllRead(user);
  }

  @Get('preferences')
  getPreferences(@CurrentUser() user: AuthUser) {
    return this.preferences.get(user);
  }

  @Put('preferences')
  @HttpCode(HttpStatus.NO_CONTENT)
  async setPreference(
    @CurrentUser() user: AuthUser,
    @Body(new ZodBodyPipe(preferenceSchema)) body: z.output<typeof preferenceSchema>,
  ) {
    await this.preferences.set(user, body);
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  async read(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    await this.notifications.markRead(user, id);
  }
}

/** Push cihaz kaydı (mobil uygulama Faz 9'da; uçlar şimdiden hazır). */
@AllowSuspended()
@Controller('v1/devices')
export class DevicesController {
  constructor(private readonly preferences: NotificationPreferencesService) {}

  @Post()
  @AuthThrottle()
  register(
    @CurrentUser() user: AuthUser,
    @Body(new ZodBodyPipe(deviceSchema)) body: z.output<typeof deviceSchema>,
  ) {
    return this.preferences.registerDevice(user, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    await this.preferences.removeDevice(user, id);
  }
}
