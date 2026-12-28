import type { Carrier } from '@argus/config';
import type { DeliveryAddressView } from './orders';

/** Adres defteri (ADR-0126). API sırası: önce varsayılan, sonra yeniden eskiye. */
export interface SavedAddress {
  readonly id: string;
  readonly label: string | null;
  readonly isDefault: boolean;
  readonly address: DeliveryAddressView;
  readonly regionId: string | null;
  /** Yerin adı, alttan üste (Kadıköy, İstanbul). */
  readonly placeNames: readonly string[];
}

export interface AddressBookView {
  readonly items: readonly SavedAddress[];
  readonly max: number;
}

/** Kayıtlı adresin form alanları: ödeme formu yeni yazılmış adresle aynı alanları gönderir. */
export function addressFields(address: DeliveryAddressView): Record<string, string> {
  return Object.fromEntries(
    Object.entries(address)
      .filter(([, value]) => value)
      .map(([field, value]) => [`address.${field}`, String(value)]),
  );
}

/** Tek satırlık gösterim; teslim noktasında firma adı çağırandan gelir. */
export function addressLine(
  { address, placeNames }: Pick<SavedAddress, 'address' | 'placeNames'>,
  carrierName?: string,
): string {
  const parts =
    address.kind === 'POINT'
      ? [carrierName, address.pointCode]
      : [
          address.line,
          address.neighborhood,
          [address.postalCode, placeNames.join(', ')].filter(Boolean).join(' '),
        ];
  return parts.filter(Boolean).join(', ');
}

/** Bu ödemede seçilebilen adresler: ofis adresi yalnızca firması kullanılabiliyorsa. */
export function usableAddresses(
  items: readonly SavedAddress[],
  pointCarriers: readonly Carrier[],
): readonly SavedAddress[] {
  return items.filter(({ address }) =>
    address.kind === 'POINT'
      ? address.carrier !== undefined && pointCarriers.includes(address.carrier)
      : true,
  );
}
