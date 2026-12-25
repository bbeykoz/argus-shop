import type { Database } from '../infra/database-router.js';
import type { SettlementRecord } from './payment.provider.js';

/**
 * Platform kayıtlarına göre [from, to) aralığında kuruluşta gerçekleşmiş olması gereken
 * işlemler (ADR-0034): başarılı tahsilat (doping ve abonelik kart ödemeleri dahil), tamamlanmış onay ve
 * iade komutu, ödenmiş çekim.
 */
export async function localSettlementRecords(
  db: Database,
  from: Date,
  to: Date,
): Promise<SettlementRecord[]> {
  const range = { gte: from, lt: to };
  const [payments, baskets, promotions, subscriptions, commands, withdrawals] = await Promise.all([
    db.payment.findMany({
      where: {
        status: 'SUCCEEDED',
        providerRef: { not: null },
        updatedAt: range,
        // Sepet payları kuruluşta ayrı tahsilat değildir: tek tahsilat grup satırıdır (ADR-0100).
        groupPaymentId: null,
      },
    }),
    db.groupPayment.findMany({
      where: { status: 'SUCCEEDED', providerRef: { not: null }, paidAt: range },
    }),
    // Doping kart ödemeleri de kuruluşta tahsilattır (emanetsiz, ADR-0056).
    db.promotionPurchase.findMany({
      where: { method: 'CARD', status: 'PAID', providerRef: { not: null }, paidAt: range },
    }),
    // Mağaza aboneliği kart ödemeleri de öyle (ADR-0057).
    db.storePurchase.findMany({
      where: { method: 'CARD', status: 'PAID', providerRef: { not: null }, paidAt: range },
    }),
    db.paymentCommand.findMany({
      where: { status: 'DONE', providerRef: { not: null }, updatedAt: range },
    }),
    db.withdrawal.findMany({
      where: { status: 'PAID', providerRef: { not: null }, paidAt: range },
    }),
  ]);
  return [
    ...payments.map((p) => ({
      entity: 'charge' as const,
      reference: p.providerRef!,
      amountMinor: Number(p.amountMinor),
      currency: p.currency,
    })),
    ...[...baskets, ...promotions, ...subscriptions].map((p) => ({
      entity: 'charge' as const,
      reference: p.providerRef!,
      amountMinor: Number(p.amountMinor),
      currency: p.currency,
    })),
    ...commands.map((c) => ({
      entity: c.type === 'APPROVE' ? ('approve' as const) : ('refund' as const),
      reference: c.providerRef!,
      amountMinor: Number(c.amountMinor),
      currency: c.currency,
    })),
    ...withdrawals.map((w) => ({
      entity: 'payout' as const,
      reference: w.providerRef!,
      amountMinor: Number(w.amountMinor),
      currency: w.currency,
    })),
  ];
}
