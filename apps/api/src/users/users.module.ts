import { Module } from '@nestjs/common';
import { MeController, PublicUsersController } from './me.controller.js';
import { StoreStatsService } from './store-stats.service.js';
import { UsersService } from './users.service.js';

@Module({
  controllers: [MeController, PublicUsersController],
  providers: [UsersService, StoreStatsService],
  exports: [UsersService],
})
export class UsersModule {}
