import type { Carrier, ParcelSize } from '@argus/config';
import type { Market } from '@argus/types';

/** Kargo firmasından gelen takip durumu (`ShipmentStatus` ile aynı adlar, `CREATED` hariç). */
export type TrackingStatus = 'ACCEPTED' | 'IN_TRANSIT' | 'DELIVERED' | 'RETURNED';

export interface TrackingUpdate {
  /** Hareketin firmadaki kimliği: aynı hareket iki kez gelirse tek kayıt. */
  readonly key: string;
  readonly status: TrackingStatus;
  readonly occurredAt: Date;
  readonly location?: string;
}

/** Kargo bildirimi (webhook): tek gönderinin bir hareketi. */
export interface CarrierEvent extends TrackingUpdate {
  readonly id: string;
  readonly carrier: Carrier;
  readonly trackingNumber: string;
}

/** Teslim adresi (çözülmüş). Teslim noktasında `pointCode`, adreste açık adres alanları. */
export interface DeliveryAddress {
  readonly kind: 'ADDRESS' | 'POINT';
  readonly fullName: string;
  readonly phone: string;
  readonly placeId?: string;
  readonly placeCode?: string;
  readonly neighborhood?: string;
  readonly line?: string;
  readonly postalCode?: string;
  readonly carrier?: Carrier;
  readonly pointCode?: string;
}

export interface CreateShipmentInput {
  readonly market: Market;
  readonly orderId: string;
  readonly carrier: Carrier;
  readonly parcelSize: ParcelSize;
  readonly recipient: DeliveryAddress;
  /**
   * Kapıda ödeme + kontrol (наложен платеж с преглед): kurye bu tutarı alıcıdan tahsil eder,
   * alıcı ödemeden önce ürünü açıp kontrol edebilir.
   */
  readonly cashOnDelivery?: { readonly amountMinor: number; readonly currency: string };
  /** Tekrar korumalı: aynı sipariş için ikinci çağrı aynı gönderiyi döner. */
  readonly idempotencyKey: string;
}

export interface CreateShipmentResult {
  /** Satıcının şubede söylediği veya dolaba girdiği anlaşmalı gönderi kodu. */
  readonly shipmentCode: string;
  readonly trackingNumber: string;
  readonly labelUrl?: string;
  readonly providerRef: string;
}

export class CarrierSignatureError extends Error {
  constructor(message = 'Kargo bildirimi imzası geçersiz') {
    super(message);
    this.name = 'CarrierSignatureError';
  }
}

/**
 * Kargo firması sözleşmesi (ADR-0032). Gerçek uyarlamalar (Yurtiçi, Aras, MNG, PTT, Sürat;
 * Econt, Speedy, BOX NOW) sözleşmeyle gelir; bir uyarlama birden çok firmaya hizmet edebilir
 * (toplayıcı). Sipariş ve takip kodu uyarlamadan bağımsızdır.
 */
export abstract class CarrierProvider {
  abstract readonly name: string;
  abstract createShipment(input: CreateShipmentInput): Promise<CreateShipmentResult>;
  /** Elle girilen takip numarasının hareketleri (sorgu). */
  abstract track(input: {
    readonly market: Market;
    readonly carrier: Carrier;
    readonly trackingNumber: string;
  }): Promise<readonly TrackingUpdate[]>;
  /** İmzayı doğrular ve bildirimi çevirir; geçersizse `CarrierSignatureError`. */
  abstract webhook(input: {
    readonly market: Market;
    readonly headers: Readonly<Record<string, string | string[] | undefined>>;
    readonly rawBody: Buffer;
  }): CarrierEvent;
}

/** Market başına kargo uyarlaması (`CARGO_PROVIDER_*`). */
export class CarrierProviders {
  constructor(private readonly byMarket: Readonly<Record<Market, CarrierProvider>>) {}

  for(market: Market): CarrierProvider {
    return this.byMarket[market];
  }
}
