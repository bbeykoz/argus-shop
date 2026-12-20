import { randomUUID } from 'expo-crypto';
import { File } from 'expo-file-system';
import { FileSystemUploadType, uploadAsync } from 'expo-file-system/legacy';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import type { ApiClient } from './api/client';
import type { MessageView } from './api/messaging-types';
import type { ListingSuggestion, OwnPhoto, UploadTicket } from './api/sell-types';
import type { ApiError, ApiResult } from './api/types';
import type { LocalPhoto } from './quick-listing';

/** İlan fotoğrafı: uzun kenar en çok 2048 px, JPEG. HEIC ve PNG de JPEG'e çevrilir. */
export const PHOTO_EDGE = 2048;
export const PHOTO_QUALITY = 0.82;
/** Öneri fotoğrafı küçük: uzun kenar 1024 px (API sınırı 1 MB). */
export const SUGGESTION_EDGE = 1024;
export const SUGGESTION_QUALITY = 0.7;
const JPEG = 'image/jpeg';

export type PickResult =
  | { readonly status: 'ok'; readonly photos: readonly LocalPhoto[] }
  | { readonly status: 'cancelled' }
  | { readonly status: 'denied'; readonly canAskAgain: boolean }
  | { readonly status: 'failed' };

/**
 * Cihaz fotoğrafını JPEG'e çevirir ve küçültür (HEIC dahil; EXIF ve konum bilgisi yeniden
 * kodlamada düşer). Büyük fotoğraf belleğe tam boy yüklenmez: çözme sırasında küçültülür.
 */
export async function prepareImage(
  uri: string,
  edge = PHOTO_EDGE,
  quality = PHOTO_QUALITY,
): Promise<LocalPhoto> {
  const context = ImageManipulator.manipulate(uri, { maxWidth: edge, maxHeight: edge });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: quality });
  return { id: randomUUID(), uri: saved.uri, width: saved.width, height: saved.height };
}

/**
 * Kamera veya galeriden fotoğraf. İzin yalnızca bu dokunuşla istenir (kamera); galeri iOS ve
 * Android'in seçicisiyle izin istemeden açılır. En çok `remaining` fotoğraf seçilir.
 */
export async function pickPhotos(
  source: 'camera' | 'library',
  remaining: number,
): Promise<PickResult> {
  try {
    if (source === 'camera') {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) return { status: 'denied', canAskAgain: permission.canAskAgain };
    }
    const options: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      quality: 1,
      exif: false,
      ...(source === 'library'
        ? {
            allowsMultipleSelection: remaining > 1,
            selectionLimit: remaining,
            orderedSelection: true,
          }
        : {}),
    };
    const result =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
    if (result.canceled) return { status: 'cancelled' };
    const photos: LocalPhoto[] = [];
    for (const asset of result.assets.slice(0, remaining)) {
      photos.push(await prepareImage(asset.uri));
    }
    return { status: 'ok', photos };
  } catch {
    return { status: 'failed' };
  }
}

/** Dosyayı imzalı adrese olduğu gibi yükler (gövde dosyanın baytları). */
async function put(ticket: UploadTicket, uri: string): Promise<boolean> {
  try {
    const response = await uploadAsync(ticket.uploadUrl, uri, {
      httpMethod: 'PUT',
      uploadType: FileSystemUploadType.BINARY_CONTENT,
      // Uzunluğu yerel katman dosyadan yazar; imzadaki tür aynen gönderilir.
      headers: { 'Content-Type': ticket.headers['Content-Type'] ?? JPEG },
    });
    return response.status >= 200 && response.status < 300;
  } catch {
    return false;
  }
}

const failed = (message: string): ApiResult<never> => ({
  ok: false,
  error: { status: 0, code: 'mobile.sell.uploadFailed', message } satisfies ApiError,
});

/** Dosya boyutu (imzalı yükleme adresi boyutla birlikte istenir). */
export function fileSize(uri: string): number {
  return new File(uri).size ?? 0;
}

/**
 * İlan fotoğrafı: yükleme adresi → depoya yükleme → ilana bağlama. Fotoğraf sunucuda işlenir
 * (`PROCESSING` → `READY`); yayından önce durum ayrıca beklenir.
 */
export async function uploadListingPhoto(
  api: ApiClient,
  listingId: string,
  photo: LocalPhoto,
  failMessage: string,
): Promise<ApiResult<{ photo: OwnPhoto }>> {
  const ticket = await api.request<UploadTicket>(`/v1/me/listings/${listingId}/photos/upload-url`, {
    method: 'POST',
    body: { contentType: JPEG, size: fileSize(photo.uri) },
  });
  if (!ticket.ok) return ticket;
  if (!(await put(ticket.data, photo.uri))) return failed(failMessage);
  return api.request<{ photo: OwnPhoto }>(`/v1/me/listings/${listingId}/photos`, {
    method: 'POST',
    body: { key: ticket.data.key },
  });
}

/**
 * Fotoğraftan kategori ve başlık önerisi (ADR-0070). Küçük bir kopya yüklenir; öneri yoksa
 * veya bir adım başarısız olursa boş öneri döner (akış öneri olmadan sürer).
 */
export async function requestSuggestion(api: ApiClient, uri: string): Promise<ListingSuggestion> {
  const empty: ListingSuggestion = { categories: [], title: null };
  try {
    const small = await prepareImage(uri, SUGGESTION_EDGE, SUGGESTION_QUALITY);
    const ticket = await api.request<UploadTicket>('/v1/listing-suggestions/upload-url', {
      method: 'POST',
      body: { contentType: JPEG, size: fileSize(small.uri) },
    });
    if (!ticket.ok || !(await put(ticket.data, small.uri))) return empty;
    const result = await api.request<ListingSuggestion>('/v1/listing-suggestions', {
      method: 'POST',
      body: { key: ticket.data.key },
    });
    return result.ok ? result.data : empty;
  } catch {
    return empty;
  }
}

/**
 * Sohbete fotoğraf (ADR-0073): yükleme adresi → depoya yükleme → ileti. Sunucu fotoğrafı işler,
 * metnini dolandırıcılık için tarar ve iletiyi döndürür.
 */
export async function sendMessagePhoto(
  api: ApiClient,
  conversationId: string,
  photo: LocalPhoto,
  failMessage: string,
): Promise<ApiResult<MessageView>> {
  const base = `/v1/conversations/${encodeURIComponent(conversationId)}/photos`;
  const ticket = await api.request<UploadTicket>(`${base}/uploads`, {
    method: 'POST',
    body: { contentType: JPEG, size: fileSize(photo.uri) },
  });
  if (!ticket.ok) return ticket;
  if (!(await put(ticket.data, photo.uri))) return failed(failMessage);
  return api.request<MessageView>(base, { method: 'POST', body: { key: ticket.data.key } });
}

/**
 * İlan fotoğrafının boyutlu kaynakları (320, 800, 1600 piksel; uzun kenar, ADR-0077). Görsel
 * bileşeni görünüm genişliği ve ekran yoğunluğuna en yakın olanı indirir: telefonda çoğunlukla
 * 800'lük sürüm, mobil veride gereksiz büyük dosya inmez.
 */
export function photoSources(photo: {
  readonly thumb: string;
  readonly medium: string;
  readonly large: string;
  readonly width: number;
  readonly height: number;
}): { uri: string; width: number; height: number }[] {
  const longest = Math.max(photo.width, photo.height, 1);
  return (
    [
      [photo.thumb, 320],
      [photo.medium, 800],
      [photo.large, 1600],
    ] as const
  ).map(([uri, size]) => {
    const scale = Math.min(1, size / longest);
    return {
      uri,
      width: Math.round(photo.width * scale),
      height: Math.round(photo.height * scale),
    };
  });
}
