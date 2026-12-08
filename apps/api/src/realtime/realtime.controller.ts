import { Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { REALTIME_PATH } from '@argus/types';
import type { AuthUser } from '../auth/auth.types.js';
import { AuthThrottle, CurrentUser } from '../auth/decorators.js';
import { RealtimeTicketsService } from './realtime-tickets.service.js';

/** Gerçek zamanlı bağlantı bileti (ADR-0026): oturumlu istek, 60 sn, tek kullanımlık. */
@Controller('v1/realtime')
export class RealtimeController {
  constructor(private readonly tickets: RealtimeTicketsService) {}

  @Post('tickets')
  @HttpCode(HttpStatus.CREATED)
  @AuthThrottle()
  async ticket(@CurrentUser() user: AuthUser) {
    return { ...(await this.tickets.issue(user)), path: REALTIME_PATH };
  }
}
