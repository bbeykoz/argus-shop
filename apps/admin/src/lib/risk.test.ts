import { describe, expect, it } from 'vitest';
import { isRiskOrderOf, parseRiskNote, riskView } from './risk';

const form = (note: string) => {
  const data = new FormData();
  data.set('note', note);
  return data;
};

describe('risk', () => {
  it('görünüm varsayılanı bekleyenler', () => {
    expect(riskView('reviewed')).toBe('reviewed');
    expect(riskView('x')).toBe('open');
    expect(riskView(undefined)).toBe('open');
  });

  it('retde gerekçe en az 20 karakter, onayda isteğe bağlı', () => {
    expect(parseRiskNote(form('  '), false)).toEqual({ ok: true, note: '' });
    expect(parseRiskNote(form('kısa'), true)).toEqual({ ok: false, code: 'too_small' });
    expect(parseRiskNote(form('a'.repeat(1001)), false)).toEqual({ ok: false, code: 'too_big' });
    expect(parseRiskNote(form('Aynı cihazdan kendi kendine satış.'), true)).toMatchObject({
      ok: true,
    });
  });

  it('sipariş kimliği markete ait olmalı', () => {
    expect(isRiskOrderOf('xx', 'TR')).toBe(false);
  });
});
