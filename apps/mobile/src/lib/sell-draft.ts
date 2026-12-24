import type { Market } from '@argus/types';
import { File, Paths } from 'expo-file-system';
import { EMPTY_DRAFT, STEPS, type LocalPhoto, type QuickDraft, type Step } from './quick-listing';

/**
 * Yarım kalan hızlı ilan cihazda saklanır (ADR-0092): uygulama kapansa da yazılanlar ve
 * seçilen fotoğraflar kaybolmaz. Market başına tek taslak; sunucuya gitmez.
 */
export interface SellDraftStore {
  read(market: Market): Promise<string | null>;
  write(market: Market, raw: string): Promise<void>;
  clear(market: Market): Promise<void>;
}

const draftFile = (market: Market) => new File(Paths.document, `argus-sell-${market}.json`);

export const fileSellDraftStore: SellDraftStore = {
  async read(market) {
    const file = draftFile(market);
    return file.exists ? file.text() : null;
  },
  async write(market, raw) {
    const file = draftFile(market);
    if (!file.exists) file.create();
    file.write(raw);
  },
  async clear(market) {
    const file = draftFile(market);
    if (file.exists) file.delete();
  },
};

/** Saklanan taslak: form, bulunulan adım ve sunucuya yüklenmiş fotoğrafların kimlikleri. */
export interface SavedSell {
  readonly draft: QuickDraft;
  readonly step: Step;
  /** Yerel fotoğraf kimliği → sunucudaki fotoğraf kimliği. */
  readonly uploaded: Readonly<Record<string, string>>;
}

const VERSION = 1;

export function serializeSell(saved: SavedSell): string {
  return JSON.stringify({ version: VERSION, ...saved });
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isPhoto = (value: unknown): value is LocalPhoto =>
  isObject(value) &&
  typeof value.id === 'string' &&
  typeof value.uri === 'string' &&
  typeof value.width === 'number' &&
  typeof value.height === 'number';

/**
 * Saklanan taslağı okur; sürümü veya biçimi uymazsa null. Dosyası silinmiş (önbellek temizlenmiş)
 * fotoğraf, sunucuya yüklenmemişse bırakılır: gösterilemez ve yüklenemez.
 */
export function parseSell(raw: string | null, exists: (uri: string) => boolean): SavedSell | null {
  if (!raw) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObject(data) || data.version !== VERSION || !isObject(data.draft)) return null;
  const draft = { ...EMPTY_DRAFT, ...data.draft } as QuickDraft;
  if (!Array.isArray(draft.photos) || !draft.photos.every(isPhoto)) return null;
  const stored = isObject(data.uploaded) ? data.uploaded : {};
  const uploaded: Record<string, string> = {};
  for (const [id, photoId] of Object.entries(stored)) {
    if (typeof photoId === 'string' && draft.listingId) uploaded[id] = photoId;
  }
  const photos = draft.photos.filter((photo) => uploaded[photo.id] || exists(photo.uri));
  const step = STEPS.includes(data.step as Step) ? (data.step as Step) : 'photos';
  return { draft: { ...draft, photos }, step, uploaded };
}

/** Kullanıcı bir şey seçmiş veya yazmış mı (boş taslak saklanmaz, sorulmaz)? */
export function touched(draft: QuickDraft): boolean {
  return draft.photos.length > 0 || draft.title.trim() !== '' || draft.listingId !== null;
}

/** Dosya hâlâ duruyor mu (önbellekteki fotoğraf işletim sistemince silinmiş olabilir). */
export function fileExists(uri: string): boolean {
  try {
    return new File(uri).exists;
  } catch {
    return false;
  }
}
