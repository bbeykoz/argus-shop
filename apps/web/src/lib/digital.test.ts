import { describe, expect, it } from 'vitest';
import {
  codeStatus,
  codesText,
  mergeChat,
  parseQuantity,
  parseStock,
  type ChatMessage,
} from './digital';

const message = (id: string, createdAt: string, body = id): ChatMessage => ({
  id,
  side: 'BUYER',
  mine: false,
  body,
  systemCode: null,
  warnings: [],
  redacted: false,
  createdAt,
});

describe('mergeChat', () => {
  it('aynı ileti bir kez, eskiden yeniye; aynı anda yazılanlar kimlik sırasıyla', () => {
    const page = [message('tr_b', '2026-12-10T10:00:01Z'), message('tr_a', '2026-12-10T10:00:00Z')];
    const merged = mergeChat([], page);
    expect(merged.map((m) => m.id)).toEqual(['tr_a', 'tr_b']);
    const live = mergeChat(merged, [
      message('tr_b', '2026-12-10T10:00:01Z', 'güncel'),
      message('tr_d', '2026-12-10T10:00:02Z'),
      message('tr_c', '2026-12-10T10:00:02Z'),
    ]);
    expect(live.map((m) => m.id)).toEqual(['tr_a', 'tr_b', 'tr_c', 'tr_d']);
    expect(live[1]?.body).toBe('güncel');
  });
});

describe('girdiler', () => {
  it('adet: 1 ile üst sınır arası tam sayı', () => {
    expect(parseQuantity('3', 10)).toBe(3);
    expect(parseQuantity(' 10 ', 10)).toBe(10);
    expect(parseQuantity('11', 10)).toBeNull();
    expect(parseQuantity('0', 10)).toBeNull();
    expect(parseQuantity('2.5', 10)).toBeNull();
    expect(parseQuantity('', 10)).toBeNull();
  });

  it('stok: 0 dahil, üst sınıra kadar', () => {
    expect(parseStock('0', 100)).toBe(0);
    expect(parseStock('100', 100)).toBe(100);
    expect(parseStock('101', 100)).toBeNull();
    expect(parseStock('-1', 100)).toBeNull();
    expect(parseStock('abc', 100)).toBeNull();
  });

  it('kod durumu süzgeci', () => {
    expect(codeStatus('SOLD')).toBe('SOLD');
    expect(codeStatus('sold')).toBeUndefined();
    expect(codeStatus(undefined)).toBeUndefined();
  });

  it('kodlar alt alta', () => {
    expect(
      codesText([
        { code: 'AAAA-1111', hint: '1111' },
        { code: 'BBBB-2222', hint: '2222' },
      ]),
    ).toBe('AAAA-1111\nBBBB-2222');
  });
});
