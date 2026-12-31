import { Module } from '@nestjs/common';
import { ListingsModule } from '../listings/listings.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { BoardsController, MyBoardsController } from './boards.controller.js';
import { BoardsService } from './boards.service.js';

/** Birlikte seçelim: ilanları tek bağlantıda oylama (ADR-0143). */
@Module({
  imports: [ListingsModule, NotificationsModule],
  controllers: [MyBoardsController, BoardsController],
  providers: [BoardsService],
})
export class BoardsModule {}
