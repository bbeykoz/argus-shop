import type { Market } from '@argus/types';
import { Inject, Injectable } from '@nestjs/common';
import type { RequestMeta } from '../common/request-meta.js';
import { ENV, type Env } from '../config/env.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { Database } from '../infra/database-router.js';

const DAY_MS = 86_400_000;

/**
 * Şüpheli giriş tespiti (Faz 1b): son `LOGIN_ALERT_LOOKBACK_DAYS` gün içinde ne bu tarayıcı
 * (User-Agent) ne de bu ağ (IP özeti) görülmediyse yeni cihaz sayılır. Hesabın ilk girişi
 * uyarı üretmez. Yalnızca biri değiştiyse (yolculuk, mobil ağ, tarayıcı güncellemesi)
 * uyarılmaz; gereksiz e-posta uyarıların ciddiye alınmamasına yol açar.
 */
@Injectable()
export class LoginAlertService {
  constructor(
    private readonly pii: PiiCrypto,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async isNewDevice(db: Database, market: Market, userId: string, meta: RequestMeta) {
    const since = new Date(Date.now() - this.env.LOGIN_ALERT_LOOKBACK_DAYS * DAY_MS);
    const [previous, known] = await Promise.all([
      db.session.count({ where: { userId } }),
      db.session.count({
        where: {
          userId,
          createdAt: { gte: since },
          OR: [
            { userAgent: meta.userAgent ?? null },
            { ipHash: this.pii.hash(market, 'ip', meta.ip) },
          ],
        },
      }),
    ]);
    return previous > 0 && known === 0;
  }
}
