import type { Locale, Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { CheckoutGroup, Order } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { PaymentProviders } from './payment.provider.js';

export interface CheckoutStart {
  readonly paymentId: string;
  readonly redirectUrl: string;
}

const money = (amountMinor: bigint, currency: string) => ({
  amountMinor: Number(amountMinor),
  currency: currency as 'TRY',
});

/**
 * Ödeme başlatma ve satıcının kuruluş kaydı (ADR-0031). Sipariş oluşturma ve uçları 5c'de;
 * buradaki `startCheckout` onların kullandığı yapı taşıdır.
 */
@Injectable()
export class PaymentsService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly providers: PaymentProviders,
    private readonly pii: PiiCrypto,
  ) {}

  /**
   * Siparişin ödeme sayfası oturumunu açar. Ödenmemiş, süresi dolmamış sipariş ve kuruluşta
   * etkin satıcı şarttır. Her çağrı yeni deneme açar (önceki kart reddi gibi).
   */
  async startCheckout(input: {
    readonly market: Market;
    readonly order: Order;
    readonly buyer: { readonly userId: string; readonly email: string; readonly ip: string };
    readonly locale: Locale;
    readonly returnUrl: string;
    readonly now?: Date;
  }): Promise<CheckoutStart> {
    const { market, order } = input;
    const now = input.now ?? new Date();
    if (order.status !== 'PENDING_PAYMENT' || order.paymentDeadline <= now) {
      throw new AppException('payment.errors.notPayable', HttpStatus.CONFLICT);
    }
    await this.assertOrderNotCollected(market, order.id);
    const db = this.databases.db(market);
    const seller = await db.subMerchant.findUnique({ where: { userId: order.sellerId } });
    if (seller?.status !== 'ACTIVE' || !seller.providerRef) {
      throw new AppException('payment.errors.sellerNotReady', HttpStatus.CONFLICT);
    }
    const provider = this.providers.for(market);
    const payment = await db.payment.create({
      data: {
        orderId: order.id,
        provider: provider.name,
        amountMinor: order.buyerTotalMinor,
        currency: order.currency,
      },
    });
    const session = await provider.charge({
      market,
      paymentId: payment.id,
      orderId: order.id,
      amount: money(order.buyerTotalMinor, order.currency),
      item: {
        id: order.listingId,
        title: order.listingTitle,
        subMerchantRef: seller.providerRef,
        subMerchantAmount: money(order.sellerNetMinor, order.currency),
      },
      buyer: input.buyer,
      locale: input.locale,
      returnUrl: input.returnUrl,
      expiresAt: order.paymentDeadline,
    });
    await db.payment.update({
      where: { id: payment.id },
      data: { sessionRef: session.sessionRef },
    });
    return { paymentId: payment.id, redirectUrl: session.redirectUrl };
  }

  /**
   * Sepetin tek ödeme oturumu (ADR-0100). Grubun ödenmemiş siparişlerini kapsar; her sipariş için
   * ayrı `Payment` satırı açılır, bu yüzden onay, iade ve uyuşmazlık sipariş bazında kalır.
   */
  async startGroupCheckout(input: {
    readonly market: Market;
    readonly group: CheckoutGroup;
    readonly buyer: { readonly userId: string; readonly email: string; readonly ip: string };
    readonly locale: Locale;
    readonly returnUrl: string;
    readonly now?: Date;
  }): Promise<CheckoutStart> {
    const { market, group } = input;
    const db = this.databases.db(market);
    const orders = await db.order.findMany({
      where: { checkoutGroupId: group.id, status: 'PENDING_PAYMENT' },
      orderBy: { id: 'asc' },
    });
    if (orders.length === 0 || group.paymentDeadline <= (input.now ?? new Date())) {
      throw new AppException('payment.errors.notPayable', HttpStatus.CONFLICT);
    }
    await this.assertNotCollected(
      market,
      group.id,
      orders.map((o) => o.id),
    );
    const refs = await this.sellerRefs(
      market,
      orders.map((o) => o.sellerId),
    );
    if (orders.some((o) => !refs.get(o.sellerId))) {
      throw new AppException('payment.errors.sellerNotReady', HttpStatus.CONFLICT);
    }
    const provider = this.providers.for(market);
    const totalMinor = orders.reduce((sum, o) => sum + o.buyerTotalMinor, 0n);
    const { payment, shares } = await db.$transaction(async (tx) => {
      const created = await tx.groupPayment.create({
        data: {
          groupId: group.id,
          provider: provider.name,
          amountMinor: totalMinor,
          currency: group.currency,
        },
      });
      const rows = [];
      for (const order of orders) {
        const share = await tx.payment.create({
          data: {
            orderId: order.id,
            groupPaymentId: created.id,
            provider: provider.name,
            amountMinor: order.buyerTotalMinor,
            currency: order.currency,
          },
        });
        rows.push({ order, share });
      }
      return { payment: created, shares: rows };
    });
    const session = await provider.chargeBasket({
      market,
      paymentId: payment.id,
      groupId: group.id,
      amount: money(totalMinor, group.currency),
      items: shares.map(({ order, share }) => ({
        paymentId: share.id,
        id: order.listingId,
        title: order.listingTitle,
        amount: money(order.buyerTotalMinor, order.currency),
        subMerchantRef: refs.get(order.sellerId)!,
        subMerchantAmount: money(order.sellerNetMinor, order.currency),
      })),
      buyer: input.buyer,
      locale: input.locale,
      returnUrl: input.returnUrl,
      expiresAt: group.paymentDeadline,
    });
    await db.groupPayment.update({
      where: { id: payment.id },
      data: { sessionRef: session.sessionRef },
    });
    return { paymentId: payment.id, redirectUrl: session.redirectUrl };
  }

  /** Kuruluşta etkin satıcıların referansı; kaydı kapalı olan satıcı haritada yoktur. */
  async sellerRefs(
    market: Market,
    sellerIds: readonly string[],
  ): Promise<ReadonlyMap<string, string>> {
    const rows = await this.databases.db(market).subMerchant.findMany({
      where: { userId: { in: [...new Set(sellerIds)] }, status: 'ACTIVE' },
      select: { userId: true, providerRef: true },
    });
    return new Map(rows.flatMap((s) => (s.providerRef ? [[s.userId, s.providerRef]] : [])));
  }

  /**
   * Tek siparişin ödemesi tahsil edildi ama henüz işlenmedi: ikinci kez ödetilmez ve
   * bırakılmaz (giydirme d5).
   */
  async assertOrderNotCollected(market: Market, orderId: string): Promise<void> {
    const collected = await this.databases
      .db(market)
      .payment.count({ where: { orderId, status: 'SUCCEEDED' } });
    if (collected > 0) {
      throw new AppException('payment.errors.paymentProcessing', HttpStatus.CONFLICT);
    }
  }

  /**
   * Tahsilat oldu, siparişe henüz işlenmedi (kuruluş yeniden bildirecek): sepet ikinci kez
   * ödetilmez ve siparişlerinden vazgeçilmez.
   */
  async assertNotCollected(
    market: Market,
    groupId: string,
    orderIds: readonly string[],
  ): Promise<void> {
    const db = this.databases.db(market);
    const baskets = await db.groupPayment.findMany({
      where: { groupId, status: 'SUCCEEDED' },
      select: { id: true },
    });
    const collected = await db.payment.count({
      where: {
        groupPaymentId: { in: baskets.map((basket) => basket.id) },
        orderId: { in: [...orderIds] },
      },
    });
    if (collected > 0) {
      throw new AppException('payment.errors.paymentProcessing', HttpStatus.CONFLICT);
    }
  }

  /** Satıcının kuruluş kaydı durumu. */
  async sellerAccount(auth: AuthUser) {
    const row = await this.databases
      .db(auth.market)
      .subMerchant.findUnique({ where: { userId: auth.userId } });
    return {
      status: row?.status ?? 'NONE',
      reason: row?.reason ?? null,
      updatedAt: row?.updatedAt.toISOString() ?? null,
    };
  }

  /**
   * Satıcıyı kuruluşa alt üye işyeri olarak kaydeder veya IBAN değiştiyse günceller. KYC 2
   * (kimlik + doğrulanmış IBAN) şarttır (uçta denetlenir). Kişisel veri yalnızca kuruluşa gider.
   */
  async onboardSeller(auth: AuthUser) {
    const db = this.databases.db(auth.market);
    const user = await db.user.findUniqueOrThrow({
      where: { id: auth.userId },
      include: {
        business: true,
        bankAccounts: {
          where: { deletedAt: null, verifiedAt: { not: null } },
          orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
          take: 1,
        },
        subMerchant: true,
      },
    });
    const bank = user.bankAccounts[0];
    if (!user.legalNameEnc || !user.phoneEnc || !bank) {
      throw new AppException('payment.errors.sellerAccountIncomplete', HttpStatus.CONFLICT);
    }
    const existing = user.subMerchant;
    if (existing?.status === 'ACTIVE' && existing.bankAccountId === bank.id) {
      return this.sellerAccount(auth);
    }
    const decrypt = (value: string) => this.pii.decrypt(auth.market, value);
    const business = user.business?.status === 'APPROVED' ? user.business : null;
    const provider = this.providers.for(auth.market);
    const result = await provider.createSubMerchant({
      market: auth.market,
      userId: user.id,
      type: business ? 'BUSINESS' : 'INDIVIDUAL',
      legalName: business?.legalName ?? decrypt(user.legalNameEnc),
      email: decrypt(user.emailEnc),
      phone: decrypt(user.phoneEnc),
      iban: decrypt(bank.ibanEnc),
      ...(business
        ? { taxId: decrypt(business.taxIdEnc) }
        : user.nationalIdEnc
          ? { nationalId: decrypt(user.nationalIdEnc) }
          : {}),
      ...(existing?.providerRef ? { providerRef: existing.providerRef } : {}),
    });
    const data = {
      provider: provider.name,
      providerRef: result.providerRef ?? existing?.providerRef ?? null,
      status: result.status,
      bankAccountId: bank.id,
      reason: result.reason?.slice(0, 200) ?? null,
    };
    await db.subMerchant.upsert({
      where: { userId: user.id },
      create: { userId: user.id, ...data },
      update: data,
    });
    return this.sellerAccount(auth);
  }
}
