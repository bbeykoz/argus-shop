import type { Market } from '@argus/types';
import { Injectable, Logger } from '@nestjs/common';
import { DatabaseRouter } from '../infra/database-router.js';
import { DigitalCrypto } from './digital-crypto.service.js';

/** Bir sorguda okunan kayıt sayısı. */
export const REKEY_PAGE = 200;
/** Bir çalıştırmanın süre sınırı: kalan kayıtlar sonraki çalıştırmaya kalır. */
export const REKEY_BUDGET_MS = 60_000;

export interface RekeyResult {
  readonly rekeyed: number;
  readonly failed: number;
}

/**
 * Anahtar döndürmeden sonra eski anahtarla yazılmış dijital kodları ve hesap bilgilerini güncel
 * anahtarla yeniden yazar (ADR-0087). Yalnızca eski anahtar (`DIGITAL_ENC_KEY_PREVIOUS_*`)
 * tanımlıyken çalışır. Her satır koşullu güncellenir: arada değişen satır atlanır, iş tekrar
 * çalıştırılabilir. Açılamayan satır sayılır ve günlüğe yazılır, iş durmaz.
 */
@Injectable()
export class DigitalRekeyService {
  private readonly logger = new Logger(DigitalRekeyService.name);

  constructor(
    private readonly databases: DatabaseRouter,
    private readonly crypto: DigitalCrypto,
  ) {}

  async rekey(market: Market, clock: () => number = Date.now): Promise<RekeyResult> {
    if (!this.crypto.rotating(market)) return { rekeyed: 0, failed: 0 };
    const deadline = clock() + REKEY_BUDGET_MS;
    const db = this.databases.db(market);
    const current = this.crypto.currentPrefix(market);
    let rekeyed = 0;
    let failed = 0;

    const run = async <R extends { id: string }>(
      page: (after: string | undefined) => Promise<R[]>,
      apply: (row: R) => Promise<number>,
    ) => {
      let after: string | undefined;
      while (clock() < deadline) {
        const rows = await page(after);
        for (const row of rows) {
          try {
            rekeyed += await apply(row);
          } catch (error) {
            failed++;
            this.logger.error(`Yeniden şifrelenemedi (${market} ${row.id}): ${String(error)}`);
          }
        }
        if (rows.length < REKEY_PAGE) return;
        after = rows.at(-1)?.id;
      }
    };

    await run(
      (after) =>
        db.digitalCode.findMany({
          where: { NOT: { codeEnc: { startsWith: current } }, ...(after && { id: { gt: after } }) },
          select: { id: true, listingId: true, codeEnc: true },
          orderBy: { id: 'asc' },
          take: REKEY_PAGE,
        }),
      async (code) => {
        const context = `code:${code.listingId}` as const;
        const plain = this.crypto.decrypt(market, context, code.codeEnc);
        const { count } = await db.digitalCode.updateMany({
          where: { id: code.id, codeEnc: code.codeEnc },
          data: { codeEnc: this.crypto.encrypt(market, context, plain) },
        });
        return count;
      },
    );

    await run(
      (after) =>
        db.order.findMany({
          where: {
            accountEnc: { not: null },
            NOT: { accountEnc: { startsWith: current } },
            ...(after && { id: { gt: after } }),
          },
          select: { id: true, accountEnc: true },
          orderBy: { id: 'asc' },
          take: REKEY_PAGE,
        }),
      async (order) => {
        const old = order.accountEnc!;
        const context = `account:${order.id}` as const;
        const plain = this.crypto.decrypt(market, context, old);
        const { count } = await db.order.updateMany({
          where: { id: order.id, accountEnc: old },
          data: { accountEnc: this.crypto.encrypt(market, context, plain) },
        });
        return count;
      },
    );

    return { rekeyed, failed };
  }
}
