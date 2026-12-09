import type { Market } from '@argus/types';
import { Injectable, Logger } from '@nestjs/common';
import { DatabaseRouter } from '../infra/database-router.js';
import { PaymentProviders } from './payment.provider.js';

/** Bu kadar süredir bekleyen komut taramayla yeniden kuyruğa girer (kayıp iş). */
export const COMMAND_SWEEP_GRACE_MS = 2 * 60_000;

/**
 * Kuruluşa giden komutlar (ADR-0031): onay (bloke tutarı satıcıya serbest bırak) ve iade.
 * Komut, durum geçişiyle aynı işlemde yazılır (outbox); burada kuruluşa gönderilir. Komut
 * kimliği kuruluşta tekrar anahtarıdır: aynı komut iki kez gitse de bir kez uygulanır.
 */
@Injectable()
export class PaymentCommandsService {
  private readonly logger = new Logger(PaymentCommandsService.name);

  constructor(
    private readonly databases: DatabaseRouter,
    private readonly providers: PaymentProviders,
  ) {}

  /** Bekleyen komutu gönderir. Geçici hata atılır (kuyruk yeniden dener). */
  async execute(market: Market, id: string): Promise<'DONE' | 'FAILED' | 'SKIPPED'> {
    const db = this.databases.db(market);
    const command = await db.paymentCommand.findUnique({ where: { id } });
    if (!command || command.status !== 'PENDING') return 'SKIPPED';
    const payment = await db.payment.findUniqueOrThrow({ where: { id: command.paymentId } });
    if (!payment.providerRef) throw new Error(`Ödeme kuruluş kimliği yok: ${payment.id}`);
    await db.paymentCommand.update({ where: { id }, data: { attempts: { increment: 1 } } });

    const provider = this.providers.for(market);
    const result =
      command.type === 'APPROVE'
        ? await provider.approveItem({
            market,
            providerRef: payment.providerRef,
            itemRef: payment.itemRef ?? payment.providerRef,
            idempotencyKey: command.id,
          })
        : await provider.refund({
            market,
            providerRef: payment.providerRef,
            amount: {
              amountMinor: Number(command.amountMinor),
              currency: command.currency as 'TRY',
            },
            idempotencyKey: command.id,
          });
    await db.paymentCommand.updateMany({
      where: { id, status: 'PENDING' },
      data: {
        status: result.status,
        providerRef: result.providerRef ?? null,
        lastError: result.reason ?? null,
      },
    });
    if (result.status === 'FAILED') {
      // Kesin ret: elle inceleme gerekir (mutabakat alarmı, 5e).
      this.logger.error(
        `Kuruluş komutu reddedildi (${command.type} ${id}): ${result.reason ?? '?'}`,
      );
    }
    return result.status;
  }

  /** Bütün denemeler tükendi: komut başarısız, elle inceleme. */
  async markFailed(market: Market, id: string, reason: string): Promise<void> {
    await this.databases.db(market).paymentCommand.updateMany({
      where: { id, status: 'PENDING' },
      data: { status: 'FAILED', lastError: reason.slice(0, 500) },
    });
    this.logger.error(`Kuruluş komutu başarısız (${id}): ${reason}`);
  }

  /** Kuyruktan kaybolmuş olabilecek bekleyen komutlar. */
  overdue(market: Market, now = new Date()) {
    return this.databases.db(market).paymentCommand.findMany({
      where: {
        status: 'PENDING',
        createdAt: { lt: new Date(now.getTime() - COMMAND_SWEEP_GRACE_MS) },
      },
      select: { id: true },
      take: 500,
    });
  }
}
