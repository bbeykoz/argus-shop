import { getMarketConfig } from '@argus/config';
import {
  deliveryIssues,
  depositIssues,
  expiry,
  normalizeLine,
  normalizeText,
  placeRequired,
  previousPrice,
  priceRequired,
  renewCheck,
} from './listing-rules.js';

const rules = getMarketConfig('TR').listing;
const DAY = 86_400_000;
const now = new Date('2026-12-07T12:00:00Z');
const days = (n: number) => new Date(now.getTime() + n * DAY);

describe('metin normalleştirme', () => {
  it('başlık tek satır, kontrol ve yön işaretleri temizlenir', () => {
    expect(normalizeLine('  Satılık\tbisiklet\n‮yeni\u0007  ')).toBe('Satılık bisiklet yeni');
    expect(normalizeLine('İstanbul')).toBe('İstanbul');
  });

  it('açıklamada satır sonları korunur, fazla boş satır kısalır', () => {
    expect(normalizeText('a  \r\nb\r\r\r\n\nc\u0000\td  ')).toBe('a\nb\n\nc d');
  });
});

describe('deliveryIssues', () => {
  it('dijital ürün yalnızca dijital teslim', () => {
    expect(deliveryIssues('DIGITAL', ['DIGITAL'], true)).toEqual([]);
    expect(deliveryIssues('DIGITAL', ['DIGITAL', 'SHIPPING'], false)).toEqual([
      { field: 'delivery', code: 'invalid_value' },
    ]);
    expect(deliveryIssues('DIGITAL', [], false)).toHaveLength(1);
  });

  it('fiziksel ürün en az bir teslim yolu, dijital olamaz', () => {
    expect(deliveryIssues('PHYSICAL', [], false)).toEqual([
      { field: 'delivery', code: 'too_small' },
    ]);
    expect(deliveryIssues('PHYSICAL', ['PICKUP', 'SHIPPING'], true)).toEqual([]);
    expect(deliveryIssues('VEHICLE', ['DIGITAL'], false)).toEqual([
      { field: 'delivery', code: 'invalid_value' },
    ]);
    expect(deliveryIssues('REAL_ESTATE', [], false)).toEqual([]);
  });

  it('Güvenli Öde fiziksel, araç, emlak (kapora) ve dijitalde', () => {
    expect(deliveryIssues('VEHICLE', [], true)).toEqual([]);
    expect(deliveryIssues('REAL_ESTATE', [], true)).toEqual([]);
    expect(deliveryIssues('SERVICE', [], true)).toEqual([
      { field: 'safePayment', code: 'invalid_value' },
    ]);
  });
});

describe('depositIssues', () => {
  const deposit = getMarketConfig('TR').deposit;
  const car = {
    categoryKeys: ['vehicles', 'vehicles.cars'],
    priceMinor: 100_000_000n,
    currency: 'TRY',
    safePayment: true,
    depositMinor: 2_000_000n,
  };

  it('kapora kategorisinde Güvenli Öde seçiliyse kapora zorunlu ve sınırlar içinde', () => {
    expect(depositIssues(deposit, car)).toEqual([]);
    expect(depositIssues(deposit, { ...car, depositMinor: null })).toEqual([
      { field: 'depositMinor', code: 'invalid_type' },
    ]);
    expect(depositIssues(deposit, { ...car, depositMinor: 999_999n })).toEqual([
      { field: 'depositMinor', code: 'too_small' },
    ]);
    expect(depositIssues(deposit, { ...car, depositMinor: 10_000_001n })).toEqual([
      { field: 'depositMinor', code: 'too_big' },
    ]);
  });

  it('fiyat kapora için çok düşükse Güvenli Öde açılamaz', () => {
    expect(
      depositIssues(deposit, { ...car, priceMinor: 500_000n, depositMinor: 100_000n }),
    ).toEqual([{ field: 'safePayment', code: 'invalid_value' }]);
  });

  it('kapora kategorisi dışında veya Güvenli Öde kapalıyken kapora girilemez', () => {
    const shoes = { ...car, categoryKeys: ['fashion', 'fashion.shoes'] };
    expect(depositIssues(deposit, shoes)).toEqual([
      { field: 'depositMinor', code: 'invalid_value' },
    ]);
    expect(depositIssues(deposit, { ...shoes, depositMinor: null })).toEqual([]);
    expect(depositIssues(deposit, { ...car, safePayment: false, depositMinor: null })).toEqual([]);
  });
});

describe('ilan tipi kuralları', () => {
  it('iş ilanında fiyat, dijitalde konum isteğe bağlı', () => {
    expect(priceRequired('JOB')).toBe(false);
    expect(priceRequired('PHYSICAL')).toBe(true);
    expect(placeRequired('DIGITAL')).toBe(false);
    expect(placeRequired('REAL_ESTATE')).toBe(true);
  });
});

describe('renewCheck ve expiry', () => {
  it('yayındaki ilan bitişe pencere kala yenilenir', () => {
    expect(renewCheck('ACTIVE', days(rules.renewWindowDays + 1), rules, now)).toEqual({
      ok: false,
      key: 'renewNotYet',
      days: rules.renewWindowDays,
    });
    expect(renewCheck('ACTIVE', days(rules.renewWindowDays), rules, now)).toEqual({ ok: true });
  });

  it('süresi dolan ilan belirli gün içinde yenilenir', () => {
    expect(renewCheck('EXPIRED', days(-rules.expiredRenewDays), rules, now)).toEqual({ ok: true });
    expect(renewCheck('EXPIRED', days(-rules.expiredRenewDays - 1), rules, now)).toMatchObject({
      ok: false,
      key: 'renewTooLate',
    });
    expect(renewCheck('EXPIRED', null, rules, now)).toEqual({ ok: true });
  });

  it('bitiş market süresi kadar sonra', () => {
    expect(expiry(rules, now)).toEqual(days(rules.durationDays));
  });
});

describe('previousPrice', () => {
  const change = (oldPrice: bigint, newPrice: bigint, at: Date) => ({
    oldPriceMinor: oldPrice,
    newPriceMinor: newPrice,
    createdAt: at,
  });

  it('son değişiklik rozet süresinde bir düşüşse önceki fiyat', () => {
    expect(previousPrice([], rules, now)).toBeNull();
    expect(previousPrice([change(1000n, 900n, days(-1))], rules, now)).toBe(1000);
    expect(
      previousPrice([change(1000n, 900n, days(-2)), change(900n, 950n, days(-1))], rules, now),
    ).toBeNull();
    expect(
      previousPrice([change(1000n, 900n, days(-rules.priceDropBadgeDays - 1))], rules, now),
    ).toBeNull();
  });
});
