import type { Carrier } from '@argus/config';
import type { Currency } from '@argus/types';
import type { Fulfillment, OrderRole, OrderStatus, ShipmentStatus } from './orders';

/**
 * Uyuşmazlık görünümü (API `GET /v1/orders/:id/dispute`, ADR-0044/0045/0046) ve ekran kuralları
 * (Faz 7g). Asıl denetimi API yapar; buradaki kurallar formu yalnızca doğru seçeneklerle açar.
 */

export type DisputeReason =
  | 'NOT_ARRIVED'
  | 'NOT_AS_DESCRIBED'
  | 'DAMAGED'
  | 'COUNTERFEIT'
  | 'MISSING_PARTS'
  | 'NOT_WORKING'
  | 'ACCOUNT_RECOVERED'
  | 'DEAL_NOT_COMPLETED';

export type DisputeStatus =
  | 'AWAITING_SELLER'
  | 'RETURN_PENDING'
  | 'RETURN_IN_TRANSIT'
  | 'AWAITING_INSPECTION'
  | 'IN_ARBITRATION'
  | 'DECIDED'
  | 'RESOLVED';

export type DisputeOutcome = 'FULL_REFUND' | 'PARTIAL_REFUND' | 'SELLER_FAVOR' | 'WITHDRAWN';
export type DisputeParty = 'BUYER' | 'SELLER' | 'STAFF';
export type DisputeEscalation =
  'SELLER_CONTESTED' | 'RETURN_REJECTED' | 'RETURN_FAILED' | 'RETURN_LOST' | 'ACCOUNT_RECOVERED';

export type DisputeAction =
  'appeal' | 'accept' | 'contest' | 'returnReceived' | 'returnRejected' | 'shipReturn' | 'withdraw';

interface Money {
  readonly amountMinor: number;
  readonly currency: Currency;
}

export interface DisputeShipment {
  readonly carrier: Carrier;
  readonly status: ShipmentStatus;
  readonly shipmentCode: string | null;
  readonly trackingNumber: string | null;
  readonly labelUrl: string | null;
}

export interface DisputeEvidence {
  readonly party: DisputeParty;
  readonly kind: 'IMAGE' | 'VIDEO';
  readonly contentType: string;
  readonly url: string;
  readonly createdAt: string;
}

export interface DisputeView {
  readonly reason: DisputeReason;
  readonly description: string;
  readonly status: DisputeStatus;
  readonly outcome: DisputeOutcome | null;
  readonly needsReturn: boolean;
  readonly responseDeadline: string;
  readonly sellerStatement: string | null;
  readonly refund: Money | null;
  readonly returnAddress: Readonly<Record<string, string>> | null;
  readonly returnDeadline: string | null;
  readonly returnShipment: DisputeShipment | null;
  readonly redelivery: DisputeShipment | null;
  readonly escalation: DisputeEscalation | null;
  readonly decision: {
    readonly outcome: Exclude<DisputeOutcome, 'WITHDRAWN'>;
    readonly refund: Money | null;
    readonly reason: string | null;
    readonly sendBack: boolean;
    readonly decidedAt: string;
    readonly appealDeadline: string | null;
    readonly final: boolean;
  } | null;
  readonly appeal: {
    readonly by: DisputeParty | null;
    readonly statement: string | null;
    readonly at: string;
  } | null;
  readonly returnDeliveredAt: string | null;
  readonly inspectDeadline: string | null;
  readonly returnShipping: Money | null;
  readonly outboundShipping: Money | null;
  readonly createdAt: string;
  readonly respondedAt: string | null;
  readonly resolvedAt: string | null;
  readonly evidence: readonly DisputeEvidence[];
  readonly actions: readonly DisputeAction[];
}

/** Sipariş ayrıntısındaki özet: sipariş sayfasından uyuşmazlık sayfasına bağlantı için. */
export interface DisputeLink {
  readonly status: DisputeStatus;
  readonly outcome: DisputeOutcome | null;
}

/** Kanıt dosya türleri (API `EVIDENCE_TYPES` ile aynı). */
export const EVIDENCE_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const EVIDENCE_VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'] as const;
export const EVIDENCE_ACCEPT = [...EVIDENCE_IMAGE_TYPES, ...EVIDENCE_VIDEO_TYPES].join(',');

/**
 * Web'den tek dosyanın üst sınırı: dosya Server Action gövdesiyle gider (`bodySizeLimit` 11 MB,
 * çok parçalı gövdenin payıyla). Daha büyük video mobil uygulamadan veya kısaltılarak yüklenir.
 */
export const WEB_UPLOAD_MAX_BYTES = 10 * 1024 * 1024;

/** Teslim şekline göre seçilebilen sebepler (API `reasonsFor` ile aynı). */
const REASONS: Record<'PHYSICAL' | 'DIGITAL' | 'DEPOSIT', readonly DisputeReason[]> = {
  PHYSICAL: ['NOT_ARRIVED', 'NOT_AS_DESCRIBED', 'DAMAGED', 'COUNTERFEIT', 'MISSING_PARTS'],
  DIGITAL: ['NOT_WORKING', 'NOT_AS_DESCRIBED', 'MISSING_PARTS'],
  // Kapora (Faz 8h): randevuda satış olmadı veya araç/taşınmaz ilandakinden farklı.
  DEPOSIT: ['DEAL_NOT_COMPLETED', 'NOT_AS_DESCRIBED'],
};

/** Kargo teslim bildirmeden yalnızca "ürün gelmedi" seçilebilir. */
export function disputeReasons(
  fulfillment: Fulfillment,
  status: OrderStatus,
): readonly DisputeReason[] {
  if (fulfillment === 'DIGITAL') return REASONS.DIGITAL;
  if (fulfillment === 'DEPOSIT') return REASONS.DEPOSIT;
  return status === 'SHIPPED' ? ['NOT_ARRIVED'] : REASONS.PHYSICAL;
}

/** "Ürün gelmedi" ve kaporada "satış olmadı"da kanıt isteğe bağlı; diğerlerinde en az bir dosya. */
export const evidenceRequired = (reason: DisputeReason): boolean =>
  reason !== 'NOT_ARRIVED' && reason !== 'DEAL_NOT_COMPLETED';

export interface EvidenceLimits {
  readonly max: number;
  readonly imageMaxBytes: number;
  readonly videoMaxBytes: number;
}

export type EvidenceProblem = 'type' | 'size';

/** Seçilen dosya yüklenebilir mi: tür ve boyut (web sınırı ile market sınırının küçüğü). */
export function evidenceProblem(
  file: { readonly type: string; readonly size: number },
  limits: EvidenceLimits,
): EvidenceProblem | null {
  const image = (EVIDENCE_IMAGE_TYPES as readonly string[]).includes(file.type);
  const video = (EVIDENCE_VIDEO_TYPES as readonly string[]).includes(file.type);
  if (!image && !video) return 'type';
  return file.size > evidenceMaxBytes(image ? 'IMAGE' : 'VIDEO', limits) ? 'size' : null;
}

export function evidenceMaxBytes(kind: 'IMAGE' | 'VIDEO', limits: EvidenceLimits): number {
  return Math.min(
    kind === 'IMAGE' ? limits.imageMaxBytes : limits.videoMaxBytes,
    WEB_UPLOAD_MAX_BYTES,
  );
}

/** Bayt değerini ekranda MB olarak (tam sayıya yuvarlanmış). */
export const megabytes = (bytes: number): number => Math.floor(bytes / (1024 * 1024));

/** Uyuşmazlığın o anki süresi: kimin neyi hangi tarihe kadar yapması gerektiği. */
export function disputeDeadline(
  view: DisputeView,
): { readonly key: DisputeStatus; readonly at: string } | null {
  const at = (() => {
    switch (view.status) {
      case 'AWAITING_SELLER':
        return view.responseDeadline;
      case 'RETURN_PENDING':
        return view.returnShipment ? null : view.returnDeadline;
      case 'AWAITING_INSPECTION':
        return view.inspectDeadline;
      case 'DECIDED':
        return view.decision?.appealDeadline ?? null;
      default:
        return null;
    }
  })();
  return at ? { key: view.status, at } : null;
}

export type TimelineEvent =
  'opened' | 'responded' | 'returnDelivered' | 'decided' | 'appealed' | 'resolved';

/** Uyuşmazlığın geçmişi, tarih sırasıyla. */
export function disputeTimeline(
  view: DisputeView,
): readonly { readonly event: TimelineEvent; readonly at: string }[] {
  const entries: { event: TimelineEvent; at: string | null | undefined }[] = [
    { event: 'opened', at: view.createdAt },
    { event: 'responded', at: view.respondedAt },
    { event: 'returnDelivered', at: view.returnDeliveredAt },
    { event: 'decided', at: view.decision?.decidedAt },
    { event: 'appealed', at: view.appeal?.at },
    { event: 'resolved', at: view.resolvedAt },
  ];
  return entries
    .filter((e): e is { event: TimelineEvent; at: string } => Boolean(e.at))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/** Rozet tonu: kapanana kadar uyarı, sonra sonuca göre. */
export function disputeTone(
  view: Pick<DisputeView, 'status' | 'outcome'>,
  role: OrderRole,
): 'accent' | 'trust' | 'neutral' {
  if (view.status !== 'RESOLVED' || !view.outcome) return 'accent';
  if (view.outcome === 'WITHDRAWN') return 'neutral';
  const buyerWon = view.outcome !== 'SELLER_FAVOR';
  return buyerWon === (role === 'buyer') ? 'trust' : 'neutral';
}

/** Kabul formunda iade adresi API alanlarına (`returnAddress.*` hata alanları `address.*`). */
export function addressFieldErrors(
  fields: Readonly<Record<string, string>> | undefined,
): Record<string, string> | undefined {
  if (!fields) return undefined;
  return Object.fromEntries(
    Object.entries(fields).map(([name, message]) => [
      name.startsWith('returnAddress.') ? `address.${name.slice('returnAddress.'.length)}` : name,
      message,
    ]),
  );
}
