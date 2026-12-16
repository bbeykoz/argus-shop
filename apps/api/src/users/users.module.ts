import { Module } from '@nestjs/common';
import { ReviewsModule } from '../reviews/reviews.module.js';
import { MeController, PublicUsersController } from './me.controller.js';
import { StoreStatsService } from './store-stats.service.js';
import { UsersService } from './users.service.js';

@Module({
  imports: [ReviewsModule],
  controllers: [MeController, PublicUsersController],
  providers: [UsersService, StoreStatsService],
  exports: [UsersService],
})
export class UsersModule {}
