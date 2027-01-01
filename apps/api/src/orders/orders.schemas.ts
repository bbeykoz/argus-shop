import { APPOINTMENT_KINDS, CARRIERS } from '@argus/config';
import { TRACKING_NUMBER } from '@argus/types';
import { z } from 'zod';
import { searchText } from '../common/title-search.js';
import { couponCodeSchema } from '../coupons/coupons.schemas.js';

const name = z.string().trim().min(3).max(100);
const phone = z.string().trim().min(7).max(20);

/**
 * Teslim adresi (ADR-0032). `ADDRESS`: market adres modeli (TR il/ilçe, BG област/град `Place`
 * kaydıyla; mahalle/квартал serbest metin). `POINT`: kargo ofisi veya dolabı (market ayarında
 * açıksa).
 */
export const addressSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('ADDRESS'),
    fullName: name,
    phone,
    placeId: z.uuid(),
    neighborhood: z.string().trim().max(100).optional(),
    line: z.string().trim().min(5).max(250),
    postalCode: z.string().trim().max(10).optional(),
  }),
  z.strictObject({
    kind: z.literal('POINT'),
    fullName: name,
    phone,
    carrier: z.enum(CARRIERS),
    pointCode: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9-]{2,40}$/),
  }),
]);

const orderTarget = {
  listingId: z.uuid(),
  /** Beden veya renk seçeneği (ADR-0138); seçenekli üründe zorunlu. */
  variantId: z.uuid().optional(),
  /** Kabul edilen teklif (herkese açık kimlik); yoksa ilan fiyatı ("Hemen Al"). */
  offerId: z.string().max(60).optional(),
  /**
   * Kapıda ödeme market ayarında açıksa (BG). Dijital: anında teslimli kodlar (Faz 6b). Kapora:
   * araç ve emlak kategorilerinde tek seçenek (Faz 8h).
   */
  fulfillment: z.enum(['SHIPPING', 'PICKUP', 'CASH_ON_DELIVERY', 'DIGITAL', 'DEPOSIT']),
  /** Adet: dijital kodda ve stoklu mağaza ürününde 1'den fazla olabilir (sınır market ayarında). */
  quantity: z.number().int().min(1).max(100).optional(),
};

export const quoteSchema = z.strictObject({
  ...orderTarget,
  /** Kupon kodu; geçmezse tutarlar indirimsiz gelir ve neden `coupon` alanında döner. */
  coupon: couponCodeSchema.optional(),
});
export const createOrderSchema = z.strictObject({
  ...orderTarget,
  /** Kupon kodu; geçmezse sipariş açılmaz. */
  coupon: couponCodeSchema.optional(),
  address: addressSchema.optional(),
  /** Elle teslimli dijitalde zorunlu: karakter adı, sunucu vb. (yalnızca satıcı görür). */
  buyerNote: z.string().trim().min(2).max(500).optional(),
});

export const shipmentSchema = z.discriminatedUnion('mode', [
  z.strictObject({ mode: z.literal('PLATFORM'), carrier: z.enum(CARRIERS) }),
  z.strictObject({
    mode: z.literal('MANUAL'),
    carrier: z.enum(CARRIERS),
    trackingNumber: z.string().trim().regex(TRACKING_NUMBER),
  }),
]);

export const handoverSchema = z.strictObject({
  /** 6 haneli PIN veya QR içeriği. */
  code: z
    .string()
    .trim()
    .regex(/^(\d{6}|ARGUS-HO:[a-z]{2}_[0-9a-f-]{36}:\d{6})$/),
});

/** Siparişler listesinin süzgeci: devam eden, tamamlanan, iptal veya iade edilen. */
export const ORDER_STATES = ['open', 'completed', 'cancelled'] as const;
export type OrderState = (typeof ORDER_STATES)[number];

export const listQuerySchema = z.object({
  role: z.enum(['buyer', 'seller']).default('buyer'),
  cursor: z.uuid().optional(),
  /** Ürün adında arama ve durum süzgeci (ADR-0146). */
  q: z.unknown().transform(searchText),
  state: z.enum(ORDER_STATES).optional(),
});

export type AddressInput = z.output<typeof addressSchema>;
export type QuoteInput = z.output<typeof quoteSchema>;
export type CreateOrderInput = z.output<typeof createOrderSchema>;
export type ShipmentInput = z.output<typeof shipmentSchema>;
export type HandoverInput = z.output<typeof handoverSchema>;

/** Kapora randevusu (Faz 8h): satıcı girer; süre sınırları serviste denetlenir. */
export const appointmentSchema = z.strictObject({
  at: z.iso.datetime({ offset: true }),
  kind: z.enum(APPOINTMENT_KINDS),
  note: z.string().trim().min(3).max(200),
});
export type AppointmentInput = z.infer<typeof appointmentSchema>;
