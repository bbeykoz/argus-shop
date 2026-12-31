import { describe, expect, it } from 'vitest';
import {
  filledStars,
  isReviewId,
  photosFilter,
  ratingFilter,
  reviewsQuery,
  sharePercent,
} from './reviews';

const ID = 'tr_0190a000-0000-7000-8000-000000000004';

describe('ratingFilter', () => {
  it('1–5 arası tek rakam', () => {
    expect(ratingFilter('4')).toBe(4);
    expect(ratingFilter(['5', '1'])).toBe(5);
  });
  it('geçersiz değerler', () => {
    for (const value of ['0', '6', '4.5', ' 4', 'abc', undefined, null, 4]) {
      expect(ratingFilter(value)).toBeUndefined();
    }
  });
});

describe('sharePercent', () => {
  it('yuvarlanmış yüzde; toplam 0 ise 0', () => {
    expect(sharePercent(2, 3)).toBe(67);
    expect(sharePercent(0, 0)).toBe(0);
    expect(sharePercent(5, 5)).toBe(100);
  });
});

describe('filledStars', () => {
  it('yuvarlar ve sınırlar', () => {
    expect(filledStars(4.4)).toBe(4);
    expect(filledStars(4.5)).toBe(5);
    expect(filledStars(9)).toBe(5);
    expect(filledStars(-1)).toBe(0);
  });
});

describe('reviewsQuery', () => {
  it('süzgeç ve geçerli imleç', () => {
    expect(reviewsQuery({ rating: 5 }, ID)).toBe(`?rating=5&cursor=${ID}`);
    expect(reviewsQuery({}, undefined)).toBe('');
    expect(reviewsQuery({}, '../admin')).toBe('');
  });
  it('fotoğraflı ve ilan süzgeci', () => {
    expect(reviewsQuery({ photos: true, listing: 'l1' }, undefined)).toBe(
      '?photos=true&listing=l1',
    );
    expect(reviewsQuery({ photos: false }, undefined)).toBe('');
    expect(photosFilter('1')).toBe(true);
    expect(photosFilter('true')).toBe(false);
    expect(photosFilter(undefined)).toBe(false);
  });
  it('kimlik biçimi', () => {
    expect(isReviewId(ID)).toBe(true);
    expect(isReviewId('tr_x')).toBe(false);
  });
});
