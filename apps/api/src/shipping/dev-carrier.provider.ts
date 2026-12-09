import { createHash } from 'node:crypto';
import type { Carrier } from '@argus/config';
import type { Market } from '@argus/types';
import { signDevBody, verifyDevBody } from '../common/dev-signature.js';
import {
  CarrierProvider,
  CarrierSignatureError,
  type CarrierEvent,
  type CreateShipmentInput,
  type CreateShipmentResult,
  type TrackingStatus,
  type TrackingUpdate,
} from './carrier.provider.js';

const digits = (seed: string, length: number) =>
  BigInt(`0x${createHash('sha256').update(seed).digest('hex').slice(0, 15)}`)
    .toString()
    .padStart(length, '0')
    .slice(-length);

/**
 * Geliştirme taklidi (ADR-0032): bütün firmalar için gönderi kodu ve takip numarası üretir.
 * Hareketler geliştirme ucundan (`/v1/dev/shipments/:id/advance`) imzalı bildirim olarak gelir;
 * elle girilen takip numarasının sorgusu boş döner.
 */
export class DevCarrierProvider extends CarrierProvider {
  readonly name = 'dev';

  constructor(
    private readonly secrets: Readonly<Record<Market, string>>,
    private readonly clock: () => Date = () => new Date(),
  ) {
    super();
  }

  createShipment(input: CreateShipmentInput): Promise<CreateShipmentResult> {
    // Aynı sipariş için aynı kod: tekrar güvenli.
    const seed = `${input.carrier}:${input.idempotencyKey}`;
    return Promise.resolve({
      shipmentCode: `DEV${digits(`code:${seed}`, 8)}`,
      trackingNumber: digits(`track:${seed}`, 12),
      providerRef: `dev-shp-${input.orderId}`,
    });
  }

  track(): Promise<readonly TrackingUpdate[]> {
    return Promise.resolve([]);
  }

  webhook(input: {
    readonly market: Market;
    readonly headers: Readonly<Record<string, string | string[] | undefined>>;
    readonly rawBody: Buffer;
  }): CarrierEvent {
    try {
      verifyDevBody(this.secrets[input.market], input.headers, input.rawBody, this.clock());
    } catch (error) {
      throw new CarrierSignatureError((error as Error).message);
    }
    try {
      const raw = JSON.parse(input.rawBody.toString('utf8')) as Record<string, unknown>;
      return { ...(raw as unknown as CarrierEvent), occurredAt: new Date(String(raw.occurredAt)) };
    } catch {
      throw new CarrierSignatureError('Bildirim gövdesi okunamadı');
    }
  }

  /** Kargo firmasının göndereceği bildirimi üretir (imzalı). */
  simulate(input: {
    readonly market: Market;
    readonly carrier: Carrier;
    readonly trackingNumber: string;
    readonly status: TrackingStatus;
  }): { headers: Record<string, string>; rawBody: Buffer } {
    const now = this.clock();
    const event = {
      id: `evt_${input.trackingNumber}_${input.status}`,
      key: `${input.status}`,
      carrier: input.carrier,
      trackingNumber: input.trackingNumber,
      status: input.status,
      occurredAt: now.toISOString(),
      location: 'DEV',
    };
    const rawBody = Buffer.from(JSON.stringify(event));
    return { headers: signDevBody(this.secrets[input.market], rawBody, now), rawBody };
  }
}
