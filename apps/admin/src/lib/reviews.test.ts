import { describe, expect, it } from 'vitest';
import { decisionsFor, isReviewDecision } from './reviews';

describe('decisionsFor', () => {
  it('yanıt varsa yanıtı kaldırma da sunulur', () => {
    expect(decisionsFor({ status: 'PUBLISHED', reply: 'Teşekkürler' })).toEqual([
      'PUBLISH',
      'HIDE',
      'REMOVE_REPLY',
    ]);
    expect(decisionsFor({ status: 'PENDING', reply: null })).toEqual(['PUBLISH', 'HIDE']);
  });
});

describe('isReviewDecision', () => {
  it('yalnızca bilinen kararlar', () => {
    expect(isReviewDecision('HIDE')).toBe(true);
    expect(isReviewDecision('DELETE')).toBe(false);
    expect(isReviewDecision(undefined)).toBe(false);
  });
});
