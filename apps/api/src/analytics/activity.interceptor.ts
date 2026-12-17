import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import type { Observable } from 'rxjs';
import { actorOf, type RequestWithAuth } from '../auth/auth.types.js';
import { AnalyticsTracker } from './analytics-tracker.service.js';

/**
 * Günlük aktif kullanıcı (ADR-0063): kimliği doğrulanmış her istekte kullanıcıyı sayar. Sayım
 * yanıtı beklemez ve hata vermez. Mağaza çalışanı kendi kimliğiyle sayılır.
 */
@Injectable()
export class ActivityInterceptor implements NestInterceptor {
  constructor(private readonly tracker: AnalyticsTracker) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() === 'http') {
      const auth = context.switchToHttp().getRequest<RequestWithAuth>().authUser;
      if (auth) void this.tracker.touch(auth.market, actorOf(auth));
    }
    return next.handle();
  }
}
