import { Module } from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';
import { LiveChatService } from './live-chat.service.js';
import { DevLiveChatProvider, LiveChatProvider, NoLiveChatProvider } from './live-chat.provider.js';
import { SupportDeskService } from './support-desk.service.js';
import { SupportFilesService } from './support-files.service.js';
import { SupportController, SupportDeskController } from './support.controller.js';
import { SupportQueue } from './support.queue.js';
import { SupportService } from './support.service.js';

/** `LIVE_CHAT_PROVIDER` değeri → araç. Gerçek araçlar (Crisp, Intercom) buraya eklenir. */
const LIVE_CHAT_PROVIDERS: Record<Env['LIVE_CHAT_PROVIDER'], (env: Env) => LiveChatProvider> = {
  none: () => new NoLiveChatProvider(),
  dev: (env) => new DevLiveChatProvider(env.LIVE_CHAT_IDENTITY_SECRET),
};

/** Destek talepleri ve canlı destek (Faz 8j, ADR-0062). */
@Module({
  controllers: [SupportController, SupportDeskController],
  providers: [
    SupportService,
    SupportDeskService,
    SupportFilesService,
    SupportQueue,
    LiveChatService,
    {
      provide: LiveChatProvider,
      inject: [ENV],
      useFactory: (env: Env) => LIVE_CHAT_PROVIDERS[env.LIVE_CHAT_PROVIDER](env),
    },
  ],
})
export class SupportModule {}
