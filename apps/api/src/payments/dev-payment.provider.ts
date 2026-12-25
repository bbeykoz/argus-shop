import type { Market } from '@argus/types';
import { signDevBody, verifyDevBody } from '../common/dev-signature.js';
import {
  PaymentProvider,
  WebhookSignatureError,
  type BasketChargeInput,
  type ChargeInput,
  type ChargeResult,
  type DirectChargeInput,
  type ProviderCommandResult,
  type ProviderEvent,
  type SettlementRecord,
  type SubMerchantInput,
  type SubMerchantResult,
} from './payment.provider.js';

export { DEV_SIGNATURE_HEADER } from '../common/dev-signature.js';

/** Oturum kimliği marketi taşır: geliştirme sayfası doğru veritabanına gider. */
export const devSessionRef = (market: Market, paymentId: string) =>
  `dev_${market.toLowerCase()}_${paymentId}`;

export function parseDevSessionRef(
  value: string,
): { market: Market; paymentId: string } | undefined {
  const match = /^dev_(tr|bg)_([0-9a-f-]{36})$/.exec(value);
  return match ? { market: match[1]!.toUpperCase() as Market, paymentId: match[2]! } : undefined;
}

export interface DevSession {
  readonly sessionRef: string;
  readonly market: Market;
  readonly paymentId: string;
  readonly amountMinor: number;
  readonly currency: string;
  readonly returnUrl: string;
  /** Sepet ödemesindeki payların kimlikleri. */
  readonly items?: readonly string[];
}

/**
 * Geliştirme taklidi (ADR-0031). Ödeme sayfası web'deki geliştirme sayfasıdır; oradan gelen
 * sonuç, gerçek kuruluş gibi imzalı bildirim olarak webhook ucundan işlenir. Komutlar (onay,
 * iade, aktarım) her zaman başarılıdır; olumsuz akışı denemek için tutarı 13,13 olan ödeme
 * (alt birim 1313) reddedilir.
 */
export class DevPaymentProvider extends PaymentProvider {
  readonly name = 'dev';

  constructor(
    private readonly secrets: Readonly<Record<Market, string>>,
    private readonly appBaseUrl: Readonly<Record<Market, string>>,
    private readonly clock: () => Date = () => new Date(),
    /**
     * Taklidin "kuruluş raporu": taklit durum tutmadığı için raporu platformun kayıtlarından
     * üretir (mutabakat hattını uçtan uca çalıştırmak için). Gerçek kuruluşta rapor kuruluşun API'si.
     */
    private readonly report: (input: {
      readonly market: Market;
      readonly from: Date;
      readonly to: Date;
    }) => Promise<readonly SettlementRecord[]> = () => Promise.resolve([]),
  ) {
    super();
  }

  settlementReport(input: {
    readonly market: Market;
    readonly from: Date;
    readonly to: Date;
  }): Promise<readonly SettlementRecord[]> {
    return this.report(input);
  }

  createSubMerchant(input: SubMerchantInput): Promise<SubMerchantResult> {
    return Promise.resolve({
      status: 'ACTIVE',
      providerRef: input.providerRef ?? `dev-sm-${input.userId}`,
    });
  }

  charge(input: ChargeInput): Promise<ChargeResult> {
    return this.open(input, input.paymentId);
  }

  chargeBasket(input: BasketChargeInput): Promise<ChargeResult> {
    return this.open(input, input.paymentId);
  }

  chargeDirect(input: DirectChargeInput): Promise<ChargeResult> {
    return this.open(input, input.reference);
  }

  private open(
    input: { readonly market: Market; readonly locale: string },
    reference: string,
  ): Promise<ChargeResult> {
    const sessionRef = devSessionRef(input.market, reference);
    const base = this.appBaseUrl[input.market].replace(/\/$/, '');
    return Promise.resolve({
      sessionRef,
      redirectUrl: `${base}/${input.locale}/dev-payment/${sessionRef}`,
    });
  }

  approveItem(input: { readonly idempotencyKey: string }): Promise<ProviderCommandResult> {
    return Promise.resolve({ status: 'DONE', providerRef: `dev-approve-${input.idempotencyKey}` });
  }

  refund(input: { readonly idempotencyKey: string }): Promise<ProviderCommandResult> {
    return Promise.resolve({ status: 'DONE', providerRef: `dev-refund-${input.idempotencyKey}` });
  }

  payout(input: { readonly idempotencyKey: string }): Promise<ProviderCommandResult> {
    return Promise.resolve({ status: 'DONE', providerRef: `dev-payout-${input.idempotencyKey}` });
  }

  webhook(input: {
    readonly market: Market;
    readonly headers: Readonly<Record<string, string | string[] | undefined>>;
    readonly rawBody: Buffer;
  }): ProviderEvent {
    try {
      verifyDevBody(this.secrets[input.market], input.headers, input.rawBody, this.clock());
    } catch (error) {
      throw new WebhookSignatureError((error as Error).message);
    }
    try {
      return JSON.parse(input.rawBody.toString('utf8')) as ProviderEvent;
    } catch {
      throw new WebhookSignatureError('Bildirim gövdesi okunamadı');
    }
  }

  /**
   * Geliştirme ödeme sayfasının sonucunu kuruluş bildirimine çevirir (imzalı). Gerçek kuruluşta
   * bu bildirimi kuruluş kendisi gönderir.
   */
  simulate(
    session: DevSession,
    outcome: 'success' | 'failure',
  ): { headers: Record<string, string>; rawBody: Buffer } {
    const declined = outcome === 'failure' || session.amountMinor === 1313;
    const event: ProviderEvent = declined
      ? {
          id: `evt_fail_${session.paymentId}`,
          type: 'payment.failed',
          sessionRef: session.sessionRef,
          code: 'card_declined',
        }
      : {
          id: `evt_ok_${session.paymentId}`,
          type: 'payment.succeeded',
          sessionRef: session.sessionRef,
          providerRef: `dev-pay-${session.paymentId}`,
          itemRef: `dev-item-${session.paymentId}`,
          amount: {
            amountMinor: session.amountMinor,
            currency: session.currency as 'TRY',
          },
          ...(session.items
            ? {
                items: session.items.map((paymentId) => ({
                  paymentId,
                  itemRef: `dev-item-${paymentId}`,
                })),
              }
            : {}),
        };
    const rawBody = Buffer.from(JSON.stringify(event));
    return { headers: signDevBody(this.secrets[session.market], rawBody, this.clock()), rawBody };
  }
}
