import {
  evidenceKindOf,
  evidenceRequired,
  needsReturn,
  reasonsFor,
  videoMatches,
} from './dispute-evidence.js';

const bytes = (...parts: (string | number[])[]) =>
  Uint8Array.from(
    parts.flatMap((part) =>
      typeof part === 'string' ? [...part].map((c) => c.charCodeAt(0)) : part,
    ),
  );

describe('uyuşmazlık kanıtı', () => {
  it('dosya türü: görsel, video, diğerleri reddedilir', () => {
    expect(evidenceKindOf('image/png')).toBe('IMAGE');
    expect(evidenceKindOf('video/mp4')).toBe('VIDEO');
    expect(evidenceKindOf('application/pdf')).toBeNull();
    expect(evidenceKindOf('image/svg+xml')).toBeNull();
  });

  it('video içerikten doğrulanır: MP4, QuickTime, WebM; uzantısı değiştirilmiş dosya geçmez', () => {
    const mp4 = bytes([0, 0, 0, 24], 'ftypisom', [0, 0, 2, 0]);
    const mov = bytes([0, 0, 0, 20], 'ftypqt  ', [0, 0, 0, 0]);
    const webm = bytes([0x1a, 0x45, 0xdf, 0xa3, 1, 0, 0, 0]);
    const exe = bytes('MZ', [0x90, 0, 3, 0, 0, 0, 4, 0, 0, 0, 0xff, 0xff]);
    expect(videoMatches('video/mp4', mp4)).toBe(true);
    expect(videoMatches('video/quicktime', mov)).toBe(true);
    expect(videoMatches('video/webm', webm)).toBe(true);
    expect(videoMatches('video/mp4', mov)).toBe(false);
    expect(videoMatches('video/quicktime', mp4)).toBe(false);
    expect(videoMatches('video/mp4', webm)).toBe(false);
    expect(videoMatches('video/mp4', exe)).toBe(false);
    expect(videoMatches('video/webm', exe)).toBe(false);
    expect(videoMatches('video/mp4', bytes([0, 0]))).toBe(false);
  });

  it('sebep teslim şekliyle tutarlı; gelmedi kanıtsız, iade kargosu yalnızca fiziksel üründe', () => {
    expect(reasonsFor('SHIPPING')).toContain('COUNTERFEIT');
    expect(reasonsFor('SHIPPING')).not.toContain('NOT_WORKING');
    expect(reasonsFor('DIGITAL')).toEqual(['NOT_WORKING', 'NOT_AS_DESCRIBED', 'MISSING_PARTS']);
    expect(evidenceRequired('NOT_ARRIVED')).toBe(false);
    expect(evidenceRequired('DAMAGED')).toBe(true);
    expect(needsReturn('SHIPPING', 'DAMAGED')).toBe(true);
    expect(needsReturn('SHIPPING', 'NOT_ARRIVED')).toBe(false);
    expect(needsReturn('DIGITAL', 'NOT_WORKING')).toBe(false);
  });
});
