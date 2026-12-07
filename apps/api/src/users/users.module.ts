import { Module } from '@nestjs/common';
import { MeController, PublicUsersController } from './me.controller.js';
import { UsersService } from './users.service.js';

@Module({
  controllers: [MeController, PublicUsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
