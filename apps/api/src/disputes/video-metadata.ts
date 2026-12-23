/**
 * MP4 ve QuickTime videodan meta veriyi kaldırır (ADR-0088). Dosya yeniden kodlanmaz. Meta veri
 * kutuları aynı boyutta `free` kutusuna çevrilir ve içi sıfırlanır. Böylece dosya boyutu ve
 * görüntü verisinin konumları (`stco`/`co64`) değişmez, oynatıcılar `free` kutusunu atlar.
 *
 * Temizlenenler: `udta` (ör. `©xyz` konumu, cihaz modeli), `meta` (Apple `keys`/`ilst`: konum,
 * cihaz, yazılım), `uuid` (XMP) kutuları; ayrıca zamanlı meta veri izleri (`hdlr` türü `meta`,
 * ör. iPhone konum ve sahne izleri). Görüntü ve ses izleri, dönüş matrisi (`tkhd`) korunur.
 */

/** Okunan `moov` kutusunun üst sınırı: 100 MB videoda tipik değer birkaç MB'tır. */
export const MAX_MOOV_BYTES = 32 * 1024 * 1024;
/** Üst düzey kutu sayısı sınırı: her başlık ayrı okuma ister (gerçek dosyada 3–6 kutu). */
const MAX_TOP_LEVEL_BOXES = 64;
/** Üst düzeyde temizlenen tek kutunun üst sınırı (XMP birkaç KB). */
const MAX_TOP_LEVEL_STRIP_BYTES = 4 * 1024 * 1024;

const STRIP = new Set(['udta', 'meta', 'uuid']);
/** İçine inilen kutular: meta veri `moov`, `trak` ve `mdia` altında bulunur. */
const DESCEND = new Set(['trak', 'mdia']);

export class VideoRejected extends Error {
  constructor(reason: string) {
    super(`Video işlenemedi: ${reason}`);
    this.name = 'VideoRejected';
  }
}

/** Dosyanın `offset` konumundan başlayarak aynı uzunlukta yazılacak bayt dizisi. */
export interface Patch {
  readonly offset: number;
  readonly bytes: Uint8Array;
}

interface Box {
  readonly type: string;
  readonly start: number;
  readonly size: number;
  readonly header: number;
}

const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const typeAt = (bytes: Uint8Array, at: number) =>
  String.fromCharCode(bytes[at]!, bytes[at + 1]!, bytes[at + 2]!, bytes[at + 3]!);

/** `bytes` içinde `at` konumundaki kutu başlığı; `limit` kapsayan kutunun sonu. */
function boxAt(bytes: Uint8Array, at: number, limit: number): Box {
  if (at + 8 > limit) throw new VideoRejected('kısa kutu başlığı');
  const data = view(bytes);
  let size = data.getUint32(at);
  let header = 8;
  if (size === 1) {
    if (at + 16 > limit) throw new VideoRejected('kısa kutu başlığı');
    size = Number(data.getBigUint64(at + 8));
    header = 16;
  } else if (size === 0) {
    size = limit - at;
  }
  if (size < header || at + size > limit) throw new VideoRejected('bozuk kutu boyutu');
  return { type: typeAt(bytes, at + 4), start: at, size, header };
}

function children(bytes: Uint8Array, parent: Box): Box[] {
  const boxes: Box[] = [];
  const end = parent.start + parent.size;
  for (let at = parent.start + parent.header; at < end;) {
    const box = boxAt(bytes, at, end);
    boxes.push(box);
    at += box.size;
  }
  return boxes;
}

/** Kutuyu yerinde `free` yapar: başlıktaki boyut korunur, tür ve içerik silinir. */
function neutralize(bytes: Uint8Array, box: Box): void {
  bytes.set([0x66, 0x72, 0x65, 0x65], box.start + 4);
  bytes.fill(0, box.start + box.header, box.start + box.size);
}

/** İzin işleyici türü (`mdia/hdlr`): `vide`, `soun`, `meta`... */
function handlerOf(bytes: Uint8Array, trak: Box): string | undefined {
  const mdia = children(bytes, trak).find((b) => b.type === 'mdia');
  const hdlr = mdia && children(bytes, mdia).find((b) => b.type === 'hdlr');
  // FullBox: sürüm ve bayraklar (4) + pre_defined (4) + handler_type (4).
  if (!hdlr || hdlr.size < hdlr.header + 12) return undefined;
  return typeAt(bytes, hdlr.start + hdlr.header + 8);
}

function stripInside(bytes: Uint8Array, parent: Box): number {
  let stripped = 0;
  for (const box of children(bytes, parent)) {
    if (STRIP.has(box.type) || (box.type === 'trak' && handlerOf(bytes, box) === 'meta')) {
      neutralize(bytes, box);
      stripped++;
    } else if (DESCEND.has(box.type)) {
      stripped += stripInside(bytes, box);
    }
  }
  return stripped;
}

/** Üst düzey kutu başlığı (`head` en çok 16 bayt); boyut dosyanın kalanını aşamaz. */
function topBox(head: Uint8Array, offset: number, fileSize: number): Box {
  const remaining = fileSize - offset;
  if (head.length < 8) throw new VideoRejected('kısa kutu başlığı');
  const data = view(head);
  let size = data.getUint32(0);
  let header = 8;
  if (size === 1) {
    if (head.length < 16) throw new VideoRejected('kısa kutu başlığı');
    size = Number(data.getBigUint64(8));
    header = 16;
  } else if (size === 0) {
    size = remaining;
  }
  if (size < header || size > remaining) throw new VideoRejected('bozuk kutu boyutu');
  return { type: typeAt(head, 4), start: offset, size, header };
}

/**
 * Temizlik yamalarını hesaplar. Dosya baştan sona okunmaz: üst düzey kutu başlıkları ve `moov`
 * kutusu aralıklı okumayla (`readAt`) alınır.
 */
export async function metadataPatches(
  size: number,
  readAt: (offset: number, length: number) => Promise<Uint8Array>,
): Promise<Patch[]> {
  const patches: Patch[] = [];
  let moov = false;
  let count = 0;
  const read = async (offset: number, length: number) => {
    const bytes = await readAt(offset, length);
    if (bytes.length !== length) throw new VideoRejected('eksik okuma');
    return new Uint8Array(bytes);
  };
  for (let offset = 0; offset < size;) {
    if (++count > MAX_TOP_LEVEL_BOXES) throw new VideoRejected('çok fazla kutu');
    const box = topBox(await read(offset, Math.min(16, size - offset)), offset, size);
    if (box.type === 'moov') {
      if (moov) throw new VideoRejected('birden çok moov');
      if (box.size > MAX_MOOV_BYTES) throw new VideoRejected('moov çok büyük');
      const bytes = await read(offset, box.size);
      if (stripInside(bytes, { ...box, start: 0 }) > 0) patches.push({ offset, bytes });
      moov = true;
    } else if (STRIP.has(box.type)) {
      if (box.size > MAX_TOP_LEVEL_STRIP_BYTES) throw new VideoRejected('meta veri çok büyük');
      const bytes = await read(offset, box.size);
      neutralize(bytes, { ...box, start: 0 });
      patches.push({ offset, bytes });
    }
    offset += box.size;
  }
  if (!moov) throw new VideoRejected('moov yok');
  return patches;
}

/** Dosyanın `chunkStart` konumundan başlayan parçasına çakışan yamaları uygular (yerinde). */
export function applyPatches(chunk: Uint8Array, chunkStart: number, patches: readonly Patch[]) {
  const chunkEnd = chunkStart + chunk.length;
  for (const patch of patches) {
    const from = Math.max(chunkStart, patch.offset);
    const to = Math.min(chunkEnd, patch.offset + patch.bytes.length);
    if (from >= to) continue;
    chunk.set(patch.bytes.subarray(from - patch.offset, to - patch.offset), from - chunkStart);
  }
}
