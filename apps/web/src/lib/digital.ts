import type { MessageWarning } from '@argus/config';

/**
 * Dijital teslim görünümleri (Faz 6b–6e API yanıtları) ve sayfa yardımcıları (Faz 6g).
 * Kodlar ve hesap bilgileri yalnızca istek üzerine alınır: her gösterim API'de kaydedilir.
 */

/** Alıcıya teslim edilen kodlar (`GET /v1/orders/:id/codes`). */
export interface RevealedCodes {
  readonly codes: readonly { readonly code: string; readonly hint: string }[];
  readonly firstViewedAt: string;
}

/** Elle teslimin ayrıntısı (`GET /v1/orders/:id/delivery`); kanıt adresleri süreli. */
export interface DeliveryDetails {
  readonly role: 'buyer' | 'seller';
  readonly buyerNote: string | null;
  readonly note: string | null;
  readonly proofs: readonly { readonly url: string }[];
  readonly deliveredAt: string | null;
}

export const ACCOUNT_CHECKLIST = [
  'password',
  'email',
  'twoFactor',
  'recovery',
  'sessions',
] as const;
export type ChecklistItem = (typeof ACCOUNT_CHECKLIST)[number];

/** Satıcının ilettiği hesap bilgileri. */
export interface AccountCredentials {
  readonly login: string;
  readonly password: string;
  readonly email?: string;
  readonly emailPassword?: string;
  readonly notes?: string;
}

/** Alıcının gördüğü hesap bilgileri (`GET /v1/orders/:id/account`). */
export interface AccountReveal {
  readonly account: AccountCredentials;
  readonly mediated: boolean;
  readonly checklist: readonly ChecklistItem[];
  readonly checklistConfirmedAt: string | null;
  readonly firstViewedAt: string;
}

export const ACCOUNT_FIELDS = ['login', 'password', 'email', 'emailPassword', 'notes'] as const;
export type AccountField = (typeof ACCOUNT_FIELDS)[number];
/** Zorunlu hesap alanları; diğerleri boş bırakılabilir. */
export const REQUIRED_ACCOUNT_FIELDS: readonly AccountField[] = ['login', 'password'];

export type ChatSide = 'BUYER' | 'SELLER' | 'SUPPORT';
export type ChatSystemCode =
  | 'supportJoined'
  | 'supportLeft'
  | 'accountSubmitted'
  | 'accountUpdated'
  | 'mediationVerified'
  | 'mediationRejected';

/** Aracılı siparişin sohbet iletisi (ADR-0041). Sistem iletisinde taraf ve metin yok. */
export interface ChatMessage {
  readonly id: string;
  readonly side: ChatSide | null;
  readonly mine: boolean;
  readonly body: string | null;
  readonly systemCode: ChatSystemCode | null;
  readonly warnings: readonly MessageWarning[];
  readonly redacted: boolean;
  readonly createdAt: string;
}

export interface ChatPage {
  readonly open: boolean;
  /** En yeniden eskiye. */
  readonly items: readonly ChatMessage[];
  readonly nextBefore: string | null;
}

/** Gerçek zamanlı sohbet olayı (`order:message`). */
export interface OrderMessageEvent {
  readonly orderId: string;
  readonly message: ChatMessage;
}

/**
 * Sohbet iletilerini birleştirir: aynı ileti (REST ve gerçek zamanlı) bir kez, eskiden yeniye.
 * Aynı anda yazılanlar kimlikle sıralanır (sunucu sırasıyla aynı).
 */
export function mergeChat(
  current: readonly ChatMessage[],
  incoming: readonly ChatMessage[],
): ChatMessage[] {
  const byId = new Map(current.map((m) => [m.id, m]));
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort(
    (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );
}

/** Satıcının kod deposu: satılabilir, bir siparişe ayrılmış, satılmış. */
export interface CodeStock {
  readonly available: number;
  readonly reserved: number;
  readonly sold: number;
}

export type CodeStatus = 'AVAILABLE' | 'RESERVED' | 'SOLD';
export const CODE_STATUSES: readonly CodeStatus[] = ['AVAILABLE', 'RESERVED', 'SOLD'];

/** Satıcının kod listesi: kodun yalnızca son karakterleri (`hint`) görünür. */
export interface CodeView {
  readonly id: string;
  readonly hint: string;
  readonly status: CodeStatus;
  readonly createdAt: string;
  readonly soldAt: string | null;
}

export interface CodePage {
  readonly items: readonly CodeView[];
  readonly nextCursor: string | null;
  readonly stock: CodeStock;
}

/** Kod yüklemesinin sonucu. */
export interface CodeUploadResult {
  readonly lines: number;
  readonly added: number;
  readonly duplicates: number;
  readonly invalid: number;
  readonly stock: CodeStock;
}

export function codeStatus(value: unknown): CodeStatus | undefined {
  return CODE_STATUSES.find((s) => s === value);
}

/** Bütün kodlar alt alta (panoya kopyalama). */
export function codesText(codes: RevealedCodes['codes']): string {
  return codes.map((c) => c.code).join('\n');
}

/**
 * Adet girdisi: tam sayı, 1 ile en çok `max` arası; geçersizse null. Üst sınır stok ve market
 * ayarından (ödeme sayfasının tutar dökümü API'den gelir).
 */
export function parseQuantity(raw: string, max: number): number | null {
  if (!/^\d{1,3}$/.test(raw.trim())) return null;
  const value = Number(raw.trim());
  return value >= 1 && value <= max ? value : null;
}

/** Elle teslim stoku girdisi: 0 veya pozitif tam sayı, en çok `max`; geçersizse null. */
export function parseStock(raw: string, max: number): number | null {
  if (!/^\d{1,9}$/.test(raw.trim())) return null;
  const value = Number(raw.trim());
  return value <= max ? value : null;
}
