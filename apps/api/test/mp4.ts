/** Testler için en küçük MP4/QuickTime kutu yapıları (ISO BMFF). */
export function box(type: string, ...payload: Uint8Array[]): Buffer {
  const body = Buffer.concat(payload);
  const header = Buffer.alloc(8);
  header.writeUInt32BE(8 + body.length);
  header.write(type, 4, 'latin1');
  return Buffer.concat([header, body]);
}

/** `hdlr` kutusu: sürüm/bayrak + pre_defined + işleyici türü + ayrılmış alan + ad. */
export const hdlr = (handler: string) =>
  box('hdlr', Buffer.alloc(8), Buffer.from(handler, 'latin1'), Buffer.alloc(13));

/** Konum (`©xyz`) ve Apple meta verisi içeren, görüntü izi olan küçük bir video. */
export const LOCATION = '+41.0082+028.9784/';
export function videoWithLocation(): Buffer {
  return Buffer.concat([
    box('ftyp', Buffer.from('isom\0\0\0\0isomiso2', 'latin1')),
    box(
      'moov',
      box('mvhd', Buffer.alloc(100)),
      box('trak', box('tkhd', Buffer.alloc(84)), box('mdia', hdlr('vide'))),
      box('trak', box('tkhd', Buffer.alloc(84)), box('mdia', hdlr('meta'))),
      box('udta', box('\u00a9xyz', Buffer.from(LOCATION, 'latin1'))),
      box('meta', Buffer.alloc(4), box('keys', Buffer.from('com.apple.quicktime.make', 'latin1'))),
    ),
    box('mdat', Buffer.from('frames', 'latin1')),
  ]);
}
