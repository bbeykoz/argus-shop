import type { Locale, Market, Money } from '@argus/types';

/** Alt üye işyeri (pazaryeri satıcısı) kaydı için satıcı bilgileri. Kişisel veri: loglanmaz. */
export interface SubMerchantInput {
  readonly market: Market;
  readonly userId: string;
  readonly type: 'INDIVIDUAL' | 'BUSINESS';
  readonly legalName: string;
  readonly email: string;
  readonly phone: string;
  readonly iban: string;
  /** Bireyde kimlik numarası, kurumsalda vergi / sicil numarası. */
  readonly nationalId?: string;
  readonly taxId?: string;
  /** Daha önce kayıtlıysa kuruluştaki kimlik (güncelleme). */
  readonly providerRef?: string;
}

export interface SubMerchantResult {
  readonly status: 'ACTIVE' | 'PENDING' | 'REJECTED';
  readonly providerRef?: string;
  readonly reason?: string;
}

/** Barındırılan ödeme sayfası oturumu (kuruluşun alan adında; kart verisi bize gelmez). */
export interface ChargeInput {
  readonly market: Market;
  readonly paymentId: string;
  readonly orderId: string;
  /** Alıcıdan tahsil edilecek toplam (ödeme sayfasında gösterilenle aynı). */
  readonly amount: Money;
  readonly item: {
    readonly id: string;
    readonly title: string;
    readonly subMerchantRef: string;
    /** Satıcıya serbest bırakılacak tutar (kuruluşta alt üye payı). */
    readonly subMerchantAmount: Money;
  };
  readonly buyer: { readonly userId: string; readonly email: string; readonly ip: string };
  readonly locale: Locale;
  /** Ödeme bitince alıcının döneceği adres (platform alan adı). */
  readonly returnUrl: string;
  readonly expiresAt: Date;
}

/**
 * Sepet ödemesi (ADR-0100): alıcı tek tutar öder, kuruluş onu kalem kalem satıcılara böler. Her
 * kalem ayrı bir siparişin payıdır; onay ve iade kalemin kendi kimliğiyle yapılır.
 */
export interface BasketChargeInput extends Omit<ChargeInput, 'orderId' | 'item'> {
  readonly groupId: string;
  readonly items: readonly {
    /** Platformdaki pay satırı; bildirimdeki `items` bununla eşleşir. */
    readonly paymentId: string;
    readonly id: string;
    readonly title: string;
    readonly amount: Money;
    readonly subMerchantRef: string;
    readonly subMerchantAmount: Money;
  }[];
}

/**
 * Emanetsiz tahsilat: platformun kendi geliri (doping, vitrin; Faz 8e, ADR-0056). Tutar satıcıya
 * bölünmez, kuruluşta platformun hesabına geçer. Kart verisi yine kuruluşun sayfasında girilir.
 */
export interface DirectChargeInput {
  readonly market: Market;
  /** Platformdaki tahsilat kaydının kimliği (oturum bununla eşleşir). */
  readonly reference: string;
  readonly amount: Money;
  /** Ödeme sayfasında ve ekstrede görünen açıklama. */
  readonly description: string;
  readonly buyer: { readonly userId: string; readonly email: string; readonly ip: string };
  readonly locale: Locale;
  readonly returnUrl: string;
}

export interface ChargeResult {
  readonly sessionRef: string;
  readonly redirectUrl: string;
}

export interface ProviderCommandResult {
  readonly status: 'DONE' | 'FAILED';
  readonly providerRef?: string;
  readonly reason?: string;
}

/**
 * Kuruluşun günlük mutabakat raporundaki işlem (ADR-0034). `reference` kuruluşun işlem kimliğidir
 * (bizde `providerRef` olarak saklanır).
 */
export interface SettlementRecord {
  readonly entity: 'charge' | 'refund' | 'approve' | 'payout';
  readonly reference: string;
  readonly amountMinor: number;
  readonly currency: string;
}

/** Kuruluş bildirimlerinin sağlayıcıdan bağımsız biçimi. */
export type ProviderEvent =
  | {
      readonly id: string;
      readonly type: 'payment.succeeded';
      readonly sessionRef: string;
      readonly providerRef: string;
      readonly itemRef: string;
      readonly amount: Money;
      /** Sepet ödemesinde her payın kuruluştaki kalem kimliği. */
      readonly items?: readonly { readonly paymentId: string; readonly itemRef: string }[];
    }
  | {
      readonly id: string;
      readonly type: 'payment.failed';
      readonly sessionRef: string;
      readonly code: string;
    }
  | {
      readonly id: string;
      readonly type: 'subMerchant.updated';
      readonly providerRef: string;
      readonly status: SubMerchantResult['status'];
      readonly reason?: string;
    };

export class WebhookSignatureError extends Error {
  constructor(message = 'Bildirim imzası geçersiz') {
    super(message);
    this.name = 'WebhookSignatureError';
  }
}

/**
 * Lisanslı ödeme kuruluşunun pazaryeri ürünü (ADR-0031). Platform parayı tutmaz: kuruluş tahsil
 * eder ve bloke tutar; platform yalnızca onay (serbest bırakma), iade ve aktarım komutu verir.
 * TR: iyzico / PayTR pazaryeri; BG: Stripe Connect / Mangopay. Her uyarlama bu sözleşmeyi uygular.
 */
export abstract class PaymentProvider {
  abstract readonly name: string;
  abstract createSubMerchant(input: SubMerchantInput): Promise<SubMerchantResult>;
  /** Ödeme sayfası oturumu açar (3D Secure kuruluşun sayfasında). */
  abstract charge(input: ChargeInput): Promise<ChargeResult>;
  /** Birden çok siparişin tek ödeme oturumu (sepet). */
  abstract chargeBasket(input: BasketChargeInput): Promise<ChargeResult>;
  /** Emanetsiz tahsilat oturumu (platform geliri); sonucu aynı `payment.*` bildirimleriyle gelir. */
  abstract chargeDirect(input: DirectChargeInput): Promise<ChargeResult>;
  /**
   * Bloke tutarı satıcıya serbest bırakır. Aynı `idempotencyKey` ile tekrar zararsızdır. Tutar
   * satıcıya geçecek kazançtır; kısmi iadeden sonra kalem tutarından azdır (ADR-0046).
   */
  abstract approveItem(input: {
    readonly market: Market;
    readonly providerRef: string;
    readonly itemRef: string;
    readonly amount: Money;
    readonly idempotencyKey: string;
  }): Promise<ProviderCommandResult>;
  /** Kartına iade. Aynı `idempotencyKey` ile tekrar zararsızdır. */
  abstract refund(input: {
    readonly market: Market;
    readonly providerRef: string;
    /** Sepet ödemesinde hangi kalemin iade edildiği; tek kalemli ödemede de gönderilir. */
    readonly itemRef?: string;
    readonly amount: Money;
    readonly idempotencyKey: string;
  }): Promise<ProviderCommandResult>;
  /** Satıcı bakiyesinden IBAN'a aktarım (Faz 5e). */
  abstract payout(input: {
    readonly market: Market;
    readonly subMerchantRef: string;
    readonly amount: Money;
    readonly idempotencyKey: string;
  }): Promise<ProviderCommandResult>;
  /** Günlük mutabakat raporu: [from, to) aralığında kuruluşta gerçekleşen işlemler. */
  abstract settlementReport(input: {
    readonly market: Market;
    readonly from: Date;
    readonly to: Date;
  }): Promise<readonly SettlementRecord[]>;
  /** Bildirimin imzasını doğrular ve çözer; imza geçersizse `WebhookSignatureError`. */
  abstract webhook(input: {
    readonly market: Market;
    readonly headers: Readonly<Record<string, string | string[] | undefined>>;
    readonly rawBody: Buffer;
  }): ProviderEvent;
}

/** Market başına kuruluş (env: PAYMENT_PROVIDER_TR / _BG). */
export class PaymentProviders {
  constructor(private readonly byMarket: Readonly<Record<Market, PaymentProvider>>) {}
  for(market: Market): PaymentProvider {
    return this.byMarket[market];
  }
}
