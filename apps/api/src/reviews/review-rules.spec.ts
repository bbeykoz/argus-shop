import { describe, expect, it } from 'vitest';
import {
  editableUntil,
  maskName,
  ratingPenalty,
  reviewDeadline,
  reviewStats,
  type ReviewableOrder,
} from './review-rules.js';

const DAY_MS = 86_400_000;
const closed = new Date('2027-02-01T10:00:00Z');

const order = (patch: Partial<ReviewableOrder>): ReviewableOrder => ({
  status: 'COMPLETED',
  fulfillment: 'SHIPPING',
  paidAt: new Date('2027-01-28T10:00:00Z'),
  completedAt: closed,
  cancelledAt: null,
  ...patch,
});

describe('reviewDeadline', () => {
  it('tamamlanan siparişte kapanıştan pencere sonuna kadar', () => {
    expect(reviewDeadline(order({}), ['paid', 'approved'], 30)).toEqual(
      new Date(closed.getTime() + 30 * DAY_MS),
    );
  });

  it('kaporadan vazgeçen alıcıya hak yok', () => {
    expect(
      reviewDeadline(order({ fulfillment: 'DEPOSIT' }), ['paid', 'depositForfeited'], 30),
    ).toBeNull();
  });

  it('satıcı kaynaklı iadede hak var', () => {
    const refunded = order({ status: 'REFUNDED', completedAt: null, cancelledAt: closed });
    expect(reviewDeadline(refunded, ['paid', 'cancelledBySeller'], 30)).toEqual(
      new Date(closed.getTime() + 30 * DAY_MS),
    );
    expect(reviewDeadline(refunded, ['paid', 'autoRefunded'], 30)).not.toBeNull();
    expect(reviewDeadline(refunded, ['paid', 'disputeRefunded'], 30)).not.toBeNull();
  });

  it('alıcı iptali yalnızca elden teslim dışında satıcı kaynaklı', () => {
    const refunded = order({ status: 'REFUNDED', completedAt: null, cancelledAt: closed });
    expect(reviewDeadline(refunded, ['paid', 'cancelledByBuyer'], 30)).not.toBeNull();
    expect(
      reviewDeadline({ ...refunded, fulfillment: 'PICKUP' }, ['paid', 'cancelledByBuyer'], 30),
    ).toBeNull();
  });

  it('ödenmemiş, iptal edilmiş veya açık siparişte hak yok', () => {
    expect(
      reviewDeadline(
        order({ status: 'REFUNDED', paidAt: null, completedAt: null, cancelledAt: closed }),
        ['autoRefunded'],
        30,
      ),
    ).toBeNull();
    expect(
      reviewDeadline(
        order({ status: 'CANCELLED', completedAt: null, cancelledAt: closed }),
        ['codCancelledBySeller'],
        30,
      ),
    ).toBeNull();
    expect(
      reviewDeadline(order({ status: 'SHIPPED', completedAt: null }), ['paid'], 30),
    ).toBeNull();
  });
});

describe('editableUntil', () => {
  const createdAt = new Date('2027-02-01T10:00:00Z');
  const review = { createdAt, reply: null, status: 'PUBLISHED' as const };

  it('yazıldıktan editHours saat içinde düzenlenir', () => {
    const now = new Date(createdAt.getTime() + 3_600_000);
    expect(editableUntil(review, 48, now)).toEqual(new Date(createdAt.getTime() + 48 * 3_600_000));
  });

  it('süre dolunca, yanıttan sonra veya gizlenince düzenlenemez', () => {
    const late = new Date(createdAt.getTime() + 49 * 3_600_000);
    expect(editableUntil(review, 48, late)).toBeNull();
    expect(editableUntil({ ...review, reply: 'Teşekkürler' }, 48, createdAt)).toBeNull();
    expect(editableUntil({ ...review, status: 'HIDDEN' }, 48, createdAt)).toBeNull();
  });
});

describe('reviewStats', () => {
  it('ortalama tek ondalık, dağılım yıldız başına', () => {
    const stats = reviewStats(
      [
        { rating: 5, count: 3 },
        { rating: 4, count: 1 },
        { rating: 1, count: 1 },
      ],
      { minCount: 3 },
    );
    expect(stats).toEqual({ average: 4, count: 5, distribution: [1, 0, 0, 1, 3] });
  });

  it('eşiğin altında ortalama gösterilmez', () => {
    expect(reviewStats([{ rating: 5, count: 2 }], { minCount: 3 })).toEqual({
      average: null,
      count: 2,
      distribution: [0, 0, 0, 0, 2],
    });
  });

  it('ortalamayı yuvarlar', () => {
    const stats = reviewStats(
      [
        { rating: 5, count: 2 },
        { rating: 4, count: 1 },
      ],
      { minCount: 1 },
    );
    expect(stats.average).toBe(4.7);
  });
});

describe('ratingPenalty', () => {
  const weights = { ratingPenaltyMax: 20 };

  it('4 ve üstünde veya ortalama yokken ceza yok', () => {
    expect(ratingPenalty({ average: 4 }, weights)).toBe(0);
    expect(ratingPenalty({ average: 4.8 }, weights)).toBe(0);
    expect(ratingPenalty({ average: null }, weights)).toBe(0);
    expect(ratingPenalty(null, weights)).toBe(0);
  });

  it('düşük ortalamada orantılı, 1 yıldızda tamamı', () => {
    expect(ratingPenalty({ average: 1 }, weights)).toBe(20);
    expect(ratingPenalty({ average: 2.5 }, weights)).toBe(10);
    expect(ratingPenalty({ average: 3.7 }, weights)).toBe(2);
  });
});

describe('maskName', () => {
  it('kelimelerin baş harfi kalır', () => {
    expect(maskName('ayşe yılmaz')).toBe('A*** Y***');
    expect(maskName('İsmail')).toBe('İ***');
    expect(maskName('Иван Петров Иванов')).toBe('И*** П***');
  });

  it('boş ad', () => {
    expect(maskName('  ')).toBe('***');
  });
});
