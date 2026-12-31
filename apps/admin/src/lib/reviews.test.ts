import { describe, expect, it } from 'vitest';
import { decisionsFor, isReviewDecision } from './reviews';

describe('decisionsFor', () => {
  it('yanıt ve fotoğraf kaldırma yalnızca varsa sunulur', () => {
    expect(decisionsFor({ reply: 'Teşekkürler', photos: [] })).toEqual([
      'PUBLISH',
      'HIDE',
      'REMOVE_REPLY',
    ]);
    expect(decisionsFor({ reply: null, photos: [] })).toEqual(['PUBLISH', 'HIDE']);
    const photos = [{ id: 'p1', thumb: '/s.webp', full: '/l.webp' }];
    expect(decisionsFor({ reply: null, photos })).toEqual(['PUBLISH', 'HIDE', 'REMOVE_PHOTOS']);
  });
});

describe('isReviewDecision', () => {
  it('yalnızca bilinen kararlar', () => {
    expect(isReviewDecision('HIDE')).toBe(true);
    expect(isReviewDecision('DELETE')).toBe(false);
    expect(isReviewDecision(undefined)).toBe(false);
  });
});
