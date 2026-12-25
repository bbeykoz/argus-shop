'use server';

import { getTranslations } from 'next-intl/server';
import type { FormState } from '@argus/bff';
import {
  ACCOUNT_FIELDS,
  parseStock,
  type AccountReveal,
  type ChatMessage,
  type ChatPage,
  type CodeUploadResult,
  type RevealedCodes,
} from '../../lib/digital';
import { isUuid } from '../../lib/listing-api';
import { PUBLIC_ID } from '../../lib/orders';
import { api } from '../api';
import { failure, refreshPages, success } from '../form';
import { fileField, uploadFile } from '../upload';

/**
 * Dijital teslim işlemleri (Faz 6g). Kod ve hesap bilgisi gösterimi API'de zaman, IP ve cihazla
 * kaydedilir; bu yüzden sayfa açılışında değil, kullanıcının düğmesiyle alınır.
 */

const KEY = /^[\w/-]{8,200}$/;
const MAX_CODES_TEXT = 90_000;

async function invalid<T>(): Promise<FormState<T>> {
  const t = await getTranslations('common');
  return { status: 'error', message: t('errors.notFound') };
}

const text = (form: FormData, name: string) => String(form.get(name) ?? '').trim();

/** Alıcı teslim edilen kodları görür. */
export async function revealCodesAction(id: string): Promise<FormState<RevealedCodes>> {
  if (!PUBLIC_ID.test(id)) return invalid();
  const result = await api<RevealedCodes>(`/v1/orders/${id}/codes`);
  return result.ok ? success(undefined, result.data) : failure(result.error);
}

/** Alıcı hesap bilgilerini görür (kontrol listesi bundan sonra açılır). */
export async function revealAccountAction(id: string): Promise<FormState<AccountReveal>> {
  if (!PUBLIC_ID.test(id)) return invalid();
  const result = await api<AccountReveal>(`/v1/orders/${id}/account`);
  return result.ok ? success(undefined, result.data) : failure(result.error);
}

/** Alıcı hesap güvenliği kontrol listesini tamamladı. */
export async function checklistAction(id: string): Promise<FormState> {
  if (!PUBLIC_ID.test(id)) return invalid();
  const result = await api(`/v1/orders/${id}/account/checklist`, { method: 'POST' });
  if (!result.ok) return failure(result.error);
  refreshPages();
  return success();
}

/** Bekleme süresinde hesabın geri alındığı bildirimi: satıcının kazancı bırakılmaz. */
export async function recoveryAction(id: string): Promise<FormState> {
  if (!PUBLIC_ID.test(id)) return invalid();
  const result = await api(`/v1/orders/${id}/account/recovery`, { method: 'POST' });
  if (!result.ok) return failure(result.error);
  refreshPages();
  return success();
}

/**
 * Kanıt ekran görüntüsü yüklemesi (tek dosya): imzalı adrese sunucudan yüklenir, anahtar döner.
 * Dosyalar tek tek gider; gövde sınırı (11 MB) bir görsele göredir.
 */
export async function uploadProofAction(
  id: string,
  form: FormData,
): Promise<FormState<{ key: string }>> {
  if (!PUBLIC_ID.test(id)) return invalid();
  const file = fileField(form, 'proof');
  if (!file) {
    const t = await getTranslations('web.validation');
    return { status: 'error', message: t('invalid_type') };
  }
  const uploaded = await uploadFile(`/v1/orders/${id}/delivery/proofs`, file);
  return uploaded.ok ? success(undefined, uploaded.data) : failure(uploaded.error);
}

/** Satıcı elle teslim eder: not zorunlu, kanıt görselleri isteğe bağlı. */
export async function deliverManualAction(
  id: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  if (!PUBLIC_ID.test(id)) return invalid();
  const note = text(form, 'note');
  const proofKeys = form
    .getAll('proofKey')
    .map(String)
    .filter((key) => KEY.test(key));
  const result = await api(`/v1/orders/${id}/delivery`, {
    method: 'POST',
    body: { note, proofKeys },
  });
  if (!result.ok) return failure(result.error, { note });
  refreshPages();
  return success();
}

/**
 * Satıcı hesap bilgilerini iletir. Aracılı devirde bilgiler destek görevlisine gider; doğrulanana
 * kadar yeniden gönderilerek düzeltilebilir. Parola formda geri gösterilmez.
 */
export async function deliverAccountAction(
  id: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  if (!PUBLIC_ID.test(id)) return invalid();
  const body: Record<string, string> = {};
  for (const field of ACCOUNT_FIELDS) {
    const value = text(form, field);
    if (value) body[field] = value;
  }
  const result = await api(`/v1/orders/${id}/account`, { method: 'POST', body });
  if (!result.ok) {
    return failure(result.error, {
      login: body.login ?? '',
      email: body.email ?? '',
      notes: body.notes ?? '',
    });
  }
  refreshPages();
  const t = await getTranslations('web.digital');
  return success(t('account.sent'));
}

/** Aracılı devrin sohbetine ileti. */
export async function sendOrderChatAction(
  id: string,
  message: string,
): Promise<FormState<ChatMessage>> {
  if (!PUBLIC_ID.test(id)) return invalid();
  const result = await api<ChatMessage>(`/v1/orders/${id}/chat`, {
    method: 'POST',
    body: { text: message },
  });
  return result.ok ? success(undefined, result.data) : failure(result.error, { text: message });
}

/** Sohbetin önceki sayfası (`before`) veya son sayfası (yeniden bağlanınca). */
export async function orderChatPageAction(id: string, before?: string): Promise<ChatPage | null> {
  if (!PUBLIC_ID.test(id) || (before !== undefined && !PUBLIC_ID.test(before))) return null;
  const query = before ? `?before=${encodeURIComponent(before)}` : '';
  const result = await api<ChatPage>(`/v1/orders/${id}/chat${query}`);
  return result.ok ? result.data : null;
}

/** Satıcı kod yükler: metin alanı veya CSV/TXT dosyası (her satırda bir kod). */
export async function uploadCodesAction(
  listingId: string,
  _: FormState<CodeUploadResult>,
  form: FormData,
): Promise<FormState<CodeUploadResult>> {
  if (!isUuid(listingId)) return invalid();
  const file = fileField(form, 'file');
  const raw = file ? await file.text() : String(form.get('codes') ?? '');
  if (raw.length > MAX_CODES_TEXT) {
    const t = await getTranslations('web.digital');
    return { status: 'error', message: t('codes.tooLong') };
  }
  const result = await api<CodeUploadResult>(`/v1/me/listings/${listingId}/codes`, {
    method: 'POST',
    body: { text: raw },
  });
  if (!result.ok) return failure(result.error);
  refreshPages();
  const t = await getTranslations('web.digital');
  const { added, duplicates, invalid: invalidLines } = result.data;
  return success(t('codes.uploaded', { added, duplicates, invalid: invalidLines }), result.data);
}

/** Satılmamış kodu siler (yanlış yükleme). */
export async function deleteCodeAction(listingId: string, codeId: string): Promise<FormState> {
  if (!isUuid(listingId) || !isUuid(codeId)) return invalid();
  const result = await api(`/v1/me/listings/${listingId}/codes/${codeId}`, { method: 'DELETE' });
  if (!result.ok) return failure(result.error);
  refreshPages();
  return success();
}

/** Elle teslimli ilanın stoku. */
export async function setStockAction(
  listingId: string,
  max: number,
  /** Formdaki stok; değiştiyse API kaydı geri çevirir. */
  expected: number | null,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isUuid(listingId)) return invalid();
  const raw = text(form, 'stock');
  const stock = parseStock(raw, max);
  if (stock === null) {
    const t = await getTranslations('web.validation');
    return { status: 'error', fields: { stock: t('invalid_value') }, values: { stock: raw } };
  }
  const result = await api(`/v1/me/listings/${listingId}/stock`, {
    method: 'PUT',
    body: { stock, expected },
  });
  if (!result.ok) {
    // Bu arada satış olduysa sayfa güncel sayıyı göstersin; satıcı yeniden kaydeder.
    refreshPages();
    return failure(result.error, { stock: raw });
  }
  refreshPages();
  const t = await getTranslations('web.digital');
  return success(t('stock.saved'));
}
