import { describe, expect, it } from 'vitest';
import { canUploadVideo, gallerySlides, videoLength, videoType } from './listing-video';

describe('ilan videosu', () => {
  it('tür: tarayıcının bildirdiği, yoksa uzantı; desteklenmeyen null', () => {
    expect(videoType({ name: 'a.bin', type: 'video/mp4;codecs=avc1' })).toBe('video/mp4');
    expect(videoType({ name: 'IMG_1.MOV', type: '' })).toBe('video/quicktime');
    expect(videoType({ name: 'kayit.webm', type: 'video/webm' })).toBe('video/webm');
    expect(videoType({ name: 'a.mp4', type: 'image/png' })).toBeNull();
    expect(videoType({ name: 'uzantisiz', type: '' })).toBeNull();
  });

  it('süre: dakika ve iki haneli saniye', () => {
    expect(videoLength(200)).toBe('0:01');
    expect(videoLength(7_400)).toBe('0:07');
    expect(videoLength(60_000)).toBe('1:00');
  });

  it('yeni yükleme yalnızca video yokken, hatada ve rette', () => {
    const video = (status: string) => ({ status }) as never;
    expect(canUploadVideo(null)).toBe(true);
    expect(canUploadVideo(video('FAILED'))).toBe(true);
    expect(canUploadVideo(video('REJECTED'))).toBe(true);
    expect(canUploadVideo(video('PROCESSING'))).toBe(false);
    expect(canUploadVideo(video('PENDING_REVIEW'))).toBe(false);
    expect(canUploadVideo(video('READY'))).toBe(false);
  });

  it('galeri: video kapaktan sonra; fotoğrafsız ilanda tek başına', () => {
    expect(gallerySlides(['a', 'b'], 'v')).toEqual([
      { kind: 'photo', photo: 'a', number: 1 },
      { kind: 'video', video: 'v' },
      { kind: 'photo', photo: 'b', number: 2 },
    ]);
    expect(gallerySlides([], 'v')).toEqual([{ kind: 'video', video: 'v' }]);
    expect(gallerySlides(['a'], null)).toHaveLength(1);
  });
});
