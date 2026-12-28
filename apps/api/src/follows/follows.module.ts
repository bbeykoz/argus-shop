import { Module } from '@nestjs/common';
import { ListingsModule } from '../listings/listings.module.js';
import { UsersModule } from '../users/users.module.js';
import { MyFollowsController, SellerFollowController } from './follows.controller.js';
import { SellerFollowsService } from './seller-follows.service.js';

/** Satıcı takibi (ADR-0133). Mağaza takibi ve ortak günlük özet `StoresModule`'dedir. */
@Module({
  imports: [ListingsModule, UsersModule],
  controllers: [SellerFollowController, MyFollowsController],
  providers: [SellerFollowsService],
})
export class FollowsModule {}
