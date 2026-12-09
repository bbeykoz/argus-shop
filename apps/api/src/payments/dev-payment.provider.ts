import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Market } from '@argus/types';
import {
  PaymentProvider,
  WebhookSignatureError,
  type ChargeInput,
  type ChargeResult,
  type ProviderCommandResult,
  type ProviderEvent,
  type SubMerchantInput,
  type SubMerchantResult,
} from './payment.provider.js';

export const DEV_SIGNATURE_HEADER = 'x-argus-dev-signature';
/** İmzadaki zaman damgasının kabul aralığı (tekrar saldırısına karşı). */
const SIGNATURE_TOLERANCE_MS = 5 * 60_000;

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
  ) {
    super();
  }

  createSubMerchant(input: SubMerchantInput): Promise<SubMerchantResult> {
    return Promise.resolve({
      status: 'ACTIVE',
      providerRef: input.providerRef ?? `dev-sm-${input.userId}`,
    });
  }

  charge(input: ChargeInput): Promise<ChargeResult> {
    const sessionRef = devSessionRef(input.market, input.paymentId);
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
    const header = input.headers[DEV_SIGNATURE_HEADER];
    const value = Array.isArray(header) ? header[0] : header;
    const match = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(value ?? '');
    if (!match) throw new WebhookSignatureError();
    const [, timestamp, signature] = match as unknown as [string, string, string];
    const age = Math.abs(this.clock().getTime() - Number(timestamp));
    if (age > SIGNATURE_TOLERANCE_MS) throw new WebhookSignatureError('Bildirim zaman aşımı');
    const expected = this.sign(input.market, timestamp, input.rawBody);
    if (!timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(signature, 'hex'))) {
      throw new WebhookSignatureError();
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
        };
    const rawBody = Buffer.from(JSON.stringify(event));
    const timestamp = String(this.clock().getTime());
    return {
      headers: {
        [DEV_SIGNATURE_HEADER]: `t=${timestamp},v1=${this.sign(session.market, timestamp, rawBody)}`,
      },
      rawBody,
    };
  }

  private sign(market: Market, timestamp: string, rawBody: Buffer): string {
    return createHmac('sha256', this.secrets[market])
      .update(`${timestamp}.`)
      .update(rawBody)
      .digest('hex');
  }
}
