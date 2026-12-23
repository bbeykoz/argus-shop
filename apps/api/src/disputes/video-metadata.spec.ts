import { describe, expect, it } from 'vitest';
import { box, LOCATION, videoWithLocation } from '../../test/mp4.js';
import {
  applyPatches,
  MAX_MOOV_BYTES,
  metadataPatches,
  type Patch,
  VideoRejected,
} from './video-metadata.js';

const reader = (file: Uint8Array) => async (offset: number, length: number) =>
  file.subarray(offset, offset + length);

/** Yamaları parça parça uygular (akış gibi) ve sonucu döner. */
function stripped(file: Buffer, patches: readonly Patch[], chunk = 7): Buffer {
  const out = Buffer.from(file);
  for (let at = 0; at < out.length; at += chunk) {
    applyPatches(out.subarray(at, at + chunk), at, patches);
  }
  return out;
}

describe('metadataPatches', () => {
  it('konum, Apple meta verisi ve meta izini siler; boyut ve görüntü korunur', async () => {
    const file = videoWithLocation();
    const patches = await metadataPatches(file.length, reader(file));
    const out = stripped(file, patches);
    expect(out.length).toBe(file.length);
    expect(out.includes(LOCATION)).toBe(false);
    expect(out.includes('com.apple.quicktime.make')).toBe(false);
    expect(out.includes('meta')).toBe(false);
    // Görüntü izi ve veri yerinde.
    expect(out.includes('vide')).toBe(true);
    expect(out.includes('frames')).toBe(true);
    expect(out.subarray(0, 12)).toEqual(file.subarray(0, 12));
    // Sonuç yeniden taranınca temizlenecek bir şey kalmaz.
    expect(await metadataPatches(out.length, reader(out))).toEqual([]);
  });

  it('üst düzey XMP (uuid) kutusunu ve moov sonda olan dosyayı işler', async () => {
    const xmp = box('uuid', Buffer.from('<x:xmpmeta>GPS</x:xmpmeta>', 'latin1'));
    const file = Buffer.concat([
      box('ftyp', Buffer.from('qt  \0\0\0\0', 'latin1')),
      box('mdat', Buffer.from('frames', 'latin1')),
      xmp,
      box('moov', box('mvhd', Buffer.alloc(100))),
    ]);
    const patches = await metadataPatches(file.length, reader(file));
    expect(patches).toHaveLength(1);
    expect(stripped(file, patches).includes('GPS')).toBe(false);
  });

  it('64 bit boyutlu kutuyu ve dosya sonuna uzanan (boyut 0) kutuyu okur', async () => {
    const large = Buffer.alloc(16);
    large.writeUInt32BE(1);
    large.write('mdat', 4, 'latin1');
    large.writeBigUInt64BE(16n + 6n, 8);
    const file = Buffer.concat([
      box('ftyp', Buffer.from('isom', 'latin1')),
      large,
      Buffer.from('frames', 'latin1'),
      box('moov', box('udta', Buffer.from(LOCATION, 'latin1'))),
    ]);
    const patches = await metadataPatches(file.length, reader(file));
    expect(stripped(file, patches).includes(LOCATION)).toBe(false);

    const toEnd = Buffer.concat([
      box('moov', box('mvhd')),
      Buffer.from([0, 0, 0, 0]),
      Buffer.from('mdatxxxx', 'latin1'),
    ]);
    await expect(metadataPatches(toEnd.length, reader(toEnd))).resolves.toEqual([]);
  });

  it('bozuk veya video olmayan dosyayı reddeder', async () => {
    const cases = [
      Buffer.concat([box('ftyp', Buffer.from('isom', 'latin1')), Buffer.alloc(40)]),
      Buffer.from('MZ not a video at all'),
      Buffer.concat([box('ftyp'), Buffer.from([0, 0, 1, 0]), Buffer.from('moov', 'latin1')]),
      Buffer.concat([box('moov'), box('moov')]),
      Buffer.concat([box('moov', Buffer.from([0, 0, 0, 3, 0x75, 0x64, 0x74, 0x61]))]),
      Buffer.concat(Array.from({ length: 65 }, () => box('free')).concat(box('moov'))),
    ];
    for (const file of cases) {
      await expect(metadataPatches(file.length, reader(file))).rejects.toBeInstanceOf(
        VideoRejected,
      );
    }
    const huge = Buffer.alloc(8);
    huge.writeUInt32BE(MAX_MOOV_BYTES + 8);
    huge.write('moov', 4, 'latin1');
    await expect(
      metadataPatches(MAX_MOOV_BYTES + 8, async (offset, length) =>
        offset === 0 ? Buffer.concat([huge, Buffer.alloc(length - 8)]) : new Uint8Array(length),
      ),
    ).rejects.toThrow('moov çok büyük');
    // Depo eksik bayt döndürürse güvenilmez.
    const file = videoWithLocation();
    await expect(metadataPatches(file.length, async () => new Uint8Array(4))).rejects.toThrow(
      'eksik okuma',
    );
  });
});

describe('applyPatches', () => {
  it('parça sınırlarını aşan yamayı doğru yere yazar', () => {
    const patches = [{ offset: 3, bytes: new Uint8Array([9, 9, 9, 9]) }];
    const file = new Uint8Array(10);
    applyPatches(file.subarray(0, 5), 0, patches);
    applyPatches(file.subarray(5), 5, patches);
    expect([...file]).toEqual([0, 0, 0, 9, 9, 9, 9, 0, 0, 0]);
  });
});
