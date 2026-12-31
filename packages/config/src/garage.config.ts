import type { Market } from '@argus/types';

/**
 * Garajım ve Evim (ADR-0141): kullanıcının kendi aracı ya da evi. Kategoriler fiyat göstergesiyle
 * değerlenebilenlerdir (`PRICE_COMPARISONS`); burada hangi alanların sorulduğu durur.
 */
export const GARAGE_KINDS = ['VEHICLE', 'HOME'] as const;
export type GarageKind = (typeof GARAGE_KINDS)[number];

export interface GarageForm {
  readonly kind: GarageKind;
  /** Sorulan alanlar (katalog anahtarları), formdaki sırayla. */
  readonly fields: readonly string[];
  /** Değer hesabı için gerekenler. */
  readonly required: readonly string[];
}

const CAR: GarageForm = {
  kind: 'VEHICLE',
  fields: ['brand', 'series', 'model', 'year', 'km', 'fuel', 'gear'],
  required: ['brand', 'series', 'year', 'km'],
};

/** Kategori anahtarı → form. */
export const GARAGE_FORMS: Readonly<Record<string, GarageForm>> = {
  'vehicles.cars': CAR,
  'vehicles.suv': CAR,
  'vehicles.electric': CAR,
  'vehicles.vans': CAR,
  'vehicles.motorcycles': {
    kind: 'VEHICLE',
    fields: ['brand', 'engineCc', 'year', 'km'],
    required: ['brand', 'engineCc', 'year'],
  },
  'realEstate.housing.sale': {
    kind: 'HOME',
    fields: ['rooms', 'area'],
    required: ['rooms', 'area'],
  },
};

export const GARAGE_REMINDERS = [
  'inspection',
  'insurance',
  'casco',
  'vignette',
  'earthquake',
  'homeInsurance',
] as const;
export type GarageReminder = (typeof GARAGE_REMINDERS)[number];

/** Marketin hatırlatmaları: винетка yalnızca Bulgaristan'da, DASK yalnızca Türkiye'de. */
export const GARAGE_REMINDERS_OF: Readonly<
  Record<Market, Readonly<Record<GarageKind, readonly GarageReminder[]>>>
> = {
  TR: {
    VEHICLE: ['inspection', 'insurance', 'casco'],
    HOME: ['earthquake', 'homeInsurance'],
  },
  BG: {
    VEHICLE: ['inspection', 'insurance', 'casco', 'vignette'],
    HOME: ['homeInsurance'],
  },
};
