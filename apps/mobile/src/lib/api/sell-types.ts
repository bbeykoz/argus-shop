import type { ParcelSize, ShippingPayer } from '@argus/config';
import type { DeliveryOption, ListingType } from '@argus/types';
import type { AttributeType } from './listing-types';

/** `GET /v1/categories/:id/attributes`: ilan formunun alanları. */
export interface AttributeDef {
  readonly key: string;
  readonly type: AttributeType;
  readonly name: string;
  readonly unit: string | null;
  readonly hint: string | null;
  readonly required: boolean;
  readonly dependsOn: string | null;
  readonly min: number | null;
  readonly max: number | null;
  readonly maxLength: number | null;
  /** Bağımlı alanlarda boş: seçenekler üst seçime göre ayrıca istenir. */
  readonly options: readonly AttributeOption[];
}

export interface AttributeOption {
  readonly value: string;
  readonly label: string;
}

export interface CategorySchema {
  readonly categoryId: string;
  readonly listingType: ListingType;
  readonly attributes: readonly AttributeDef[];
}

/** `POST /v1/listing-suggestions` (ADR-0070). */
export interface SuggestedCategory {
  readonly id: string;
  readonly name: string;
  readonly parents: readonly string[];
  readonly listingType: ListingType;
}

export interface ListingSuggestion {
  readonly categories: readonly SuggestedCategory[];
  readonly title: string | null;
}

/** İmzalı yükleme adresi (fotoğraf ve öneri fotoğrafı). */
export interface UploadTicket {
  readonly key: string;
  readonly uploadUrl: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly expiresIn: number;
}

export type PhotoStatus = 'PROCESSING' | 'READY' | 'FAILED';

/** Sahibinin gördüğü fotoğraf: işlenmekte olan ve işlenemeyen de (adresler yalnızca işlenince). */
export interface OwnPhoto {
  readonly id: string;
  readonly status: PhotoStatus;
  readonly failReason: string | null;
  readonly thumb?: string;
  readonly medium?: string;
  readonly width?: number;
  readonly height?: number;
}

/**
 * `GET /v1/me/listings/:id`: sahibinin görünümü (yayın öncesi fotoğraf durumu, taslağa devam).
 * Yalnızca işlenen fotoğraf denetiminde gelen alanlar isteğe bağlı.
 */
export interface OwnListing {
  readonly id: string;
  readonly slug?: string;
  readonly status: string;
  readonly photos: readonly OwnPhoto[];
  readonly title?: string;
  readonly description?: string;
  readonly category?: {
    readonly id: string;
    readonly listingType: ListingType;
    readonly path: readonly { readonly id: string; readonly key: string; readonly name: string }[];
  };
  /** Ham özellik değerleri (sayı sayı olarak). */
  readonly values?: Readonly<Record<string, unknown>> | null;
  readonly priceMinor?: number | null;
  readonly depositMinor?: number | null;
  readonly negotiable?: boolean;
  readonly swap?: boolean;
  readonly delivery?: readonly DeliveryOption[];
  readonly safePayment?: boolean;
  readonly parcelSize?: ParcelSize;
  readonly shippingPayer?: ShippingPayer;
  readonly placeId?: string | null;
  readonly location?: {
    readonly path: readonly { readonly id: string; readonly name: string }[];
    readonly neighborhood: string | null;
  } | null;
}
