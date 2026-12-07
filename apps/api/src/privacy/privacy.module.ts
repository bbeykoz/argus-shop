import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PrivacyJobs } from './privacy-jobs.service.js';
import { PrivacyController } from './privacy.controller.js';
import { PrivacyQueue } from './privacy.queue.js';
import { PrivacyService } from './privacy.service.js';

@Module({
  imports: [AuthModule],
  controllers: [PrivacyController],
  providers: [PrivacyService, PrivacyJobs, PrivacyQueue],
  exports: [PrivacyJobs],
})
export class PrivacyModule {}
