import { Module } from '@nestjs/common';
import { AuditLogService } from './audit-log.service.js';
import { BusinessReviewService } from './business-review.service.js';
import {
  BusinessReviewController,
  StaffRolesController,
  StaffUsersController,
  WorkQueuesController,
} from './staff-admin.controller.js';
import { StaffUsersService } from './staff-users.service.js';
import { WorkQueuesService } from './work-queues.service.js';

/**
 * Personel ve kullanıcı yönetimi (Faz 8a, ADR-0052): kullanıcı arama ve ayrıntı, personel
 * rolleri, kurumsal belge incelemesi ve denetim kaydı görüntüleyici.
 */
@Module({
  controllers: [
    StaffUsersController,
    StaffRolesController,
    BusinessReviewController,
    WorkQueuesController,
  ],
  providers: [StaffUsersService, BusinessReviewService, AuditLogService, WorkQueuesService],
})
export class StaffAdminModule {}
