import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ENV, type Env } from '../config/env.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { DevSocialProvider } from './dev-social.provider.js';
import { SocialProvider } from './social-provider.js';
import { SocialTicketService } from './social-ticket.service.js';
import {
  DevSocialController,
  SocialAccountsController,
  SocialAuthController,
} from './social.controller.js';
import { SocialService } from './social.service.js';

/** `SOCIAL_PROVIDER` değeri → sağlayıcı. Gerçek Google ve Apple bağlantısı buraya eklenir. */
const PROVIDERS: Record<Env['SOCIAL_PROVIDER'], (env: Env, pii: PiiCrypto) => SocialProvider> = {
  dev: (env, pii) => new DevSocialProvider(pii, env.DEFAULT_MARKET),
};

@Module({
  imports: [AuthModule],
  controllers: [SocialAuthController, SocialAccountsController, DevSocialController],
  providers: [
    SocialService,
    SocialTicketService,
    {
      provide: SocialProvider,
      inject: [ENV, PiiCrypto],
      useFactory: (env: Env, pii: PiiCrypto) => PROVIDERS[env.SOCIAL_PROVIDER](env, pii),
    },
  ],
})
export class SocialModule {}
