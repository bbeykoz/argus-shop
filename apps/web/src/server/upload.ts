import { getTranslations } from 'next-intl/server';
import { api, type ApiResult } from './api';

interface UploadTicket {
  readonly key: string;
  readonly uploadUrl: string;
  readonly headers: Readonly<Record<string, string>>;
}

/**
 * Dosyayı nesne deposuna sunucu tarafından yükler: API'den imzalı adres alınır, dosya o adrese
 * PUT edilir. Tarayıcı depoya doğrudan gitmez (CORS gerekmez); imza tür ve boyutu sabitler,
 * API kaydetmeden önce nesneyi yeniden denetler (ADR-0007, ADR-0009).
 */
export async function uploadFile(
  ticketPath: string,
  file: File,
): Promise<ApiResult<{ key: string }>> {
  const ticket = await api<UploadTicket>(ticketPath, {
    method: 'POST',
    body: { contentType: file.type, size: file.size },
  });
  if (!ticket.ok) return ticket;

  // Content-Length gövdeden hesaplanır; elle verilmez.
  const headers = Object.fromEntries(
    Object.entries(ticket.data.headers).filter(([name]) => name.toLowerCase() !== 'content-length'),
  );
  try {
    const response = await fetch(ticket.data.uploadUrl, {
      method: 'PUT',
      headers,
      body: file,
      cache: 'no-store',
    });
    if (!response.ok) throw new Error(`upload ${response.status}`);
  } catch {
    const t = await getTranslations('common');
    return {
      ok: false,
      error: { status: 503, code: 'common.errors.unavailable', message: t('errors.unavailable') },
    };
  }
  return { ok: true, status: 200, data: { key: ticket.data.key } };
}

/** Form alanındaki dosya; seçilmemişse `undefined`. */
export function fileField(form: FormData, name: string): File | undefined {
  const value = form.get(name);
  return value instanceof File && value.size > 0 ? value : undefined;
}
