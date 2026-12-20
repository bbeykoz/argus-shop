import { LOCALES } from '@argus/types';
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
  Put,
} from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, Public } from '../auth/decorators.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { AVATAR_TYPES, UsersService } from './users.service.js';
import { AllowSuspended } from '../penalties/account-standing.guard.js';
import { CachePublic } from '../common/cache-control.js';

const profileSchema = z
  .strictObject({
    displayName: z.string().trim().min(2).max(50).optional(),
    bio: z.string().trim().max(500).nullable().optional(),
    locale: z.enum(LOCALES).optional(),
    showOnlineStatus: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0);

const avatarUploadSchema = z.strictObject({
  contentType: z.enum(Object.keys(AVATAR_TYPES) as [keyof typeof AVATAR_TYPES]),
  size: z.int().positive(),
});
const avatarSchema = z.strictObject({ key: z.string().min(1).max(200) });

@Controller('v1/me')
export class MeController {
  constructor(private readonly users: UsersService) {}

  @AllowSuspended()
  @Get()
  me(@CurrentUser() user: AuthUser) {
    return this.users.me(user);
  }

  @Patch('profile')
  updateProfile(
    @CurrentUser() user: AuthUser,
    @Body(new ZodBodyPipe(profileSchema)) body: z.output<typeof profileSchema>,
    @Meta() meta: RequestMeta,
  ) {
    return this.users.updateProfile(user, body, meta);
  }

  @Post('avatar/upload-url')
  @HttpCode(HttpStatus.OK)
  avatarUploadUrl(
    @CurrentUser() user: AuthUser,
    @Body(new ZodBodyPipe(avatarUploadSchema)) body: z.output<typeof avatarUploadSchema>,
  ) {
    return this.users.createAvatarUpload(user, body.contentType, body.size);
  }

  @Put('avatar')
  setAvatar(
    @CurrentUser() user: AuthUser,
    @Body(new ZodBodyPipe(avatarSchema)) body: z.output<typeof avatarSchema>,
    @Meta() meta: RequestMeta,
  ) {
    return this.users.setAvatar(user, body.key, meta);
  }

  @Delete('avatar')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeAvatar(@CurrentUser() user: AuthUser, @Meta() meta: RequestMeta) {
    await this.users.removeAvatar(user, meta);
  }
}

@Controller('v1/users')
export class PublicUsersController {
  constructor(private readonly users: UsersService) {}

  /** Herkese açık profil (ilan sayfasındaki satıcı kartı, Faz 2). */
  @Public()
  @CachePublic('listing')
  @Get(':id')
  profile(@Param('id') id: string) {
    return this.users.publicProfile(id);
  }
}
