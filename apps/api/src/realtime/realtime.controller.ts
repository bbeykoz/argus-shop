import { Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { REALTIME_PATH } from '@argus/types';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators.js';
import { RealtimeTicketsService } from './realtime-tickets.service.js';
import { AllowSuspended } from '../penalties/account-standing.guard.js';
import { Delegable } from '../stores/store-delegation.js';

/**
 * Gerçek zamanlı bağlantı bileti (ADR-0026): oturumlu istek, 60 sn, tek kullanımlık. Genel hız
 * sınırına tabidir; giriş denemeleri için olan sıkı sınır (IP başına) burada kullanılmaz: her tam
 * sayfa yüklemesi bilet ister ve aynı IP arkasındaki kullanıcıların gerçek zamanlı bağlantısı
 * kopuyordu (ADR-0043).
 */
@AllowSuspended()
@Controller('v1/realtime')
export class RealtimeController {
  constructor(private readonly tickets: RealtimeTicketsService) {}

  @Delegable()
  @Post('tickets')
  @HttpCode(HttpStatus.CREATED)
  async ticket(@CurrentUser() user: AuthUser) {
    return { ...(await this.tickets.issue(user)), path: REALTIME_PATH };
  }
}
