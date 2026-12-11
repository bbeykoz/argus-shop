import { describe, expect, it } from 'vitest';
import { parseAddDomain, parseDecision, parseTakedown, statusOf } from './phishing';

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};

describe('sahte alan adı formları', () => {
  it('durum parametresi', () => {
    expect(statusOf('CONFIRMED')).toBe('CONFIRMED');
    expect(statusOf('x')).toBe('NEW');
    expect(statusOf(undefined)).toBe('NEW');
  });

  it('alan adı ekleme: onay kutusu, sınırlar', () => {
    expect(
      parseAddDomain(
        form({ domain: ' argus-pay.com ', note: 'Banka ihbarı geldi.', confirm: 'on' }),
      ),
    ).toEqual({
      ok: true,
      value: { domain: 'argus-pay.com', note: 'Banka ihbarı geldi.', confirm: true },
    });
    expect(
      parseAddDomain(form({ domain: 'argus-pay.com', note: 'Banka ihbarı geldi.' })),
    ).toMatchObject({
      value: { confirm: false },
    });
    expect(parseAddDomain(form({ domain: 'a.b', note: 'kısa' }))).toEqual({
      ok: false,
      fields: { domain: 'too_small', note: 'too_small' },
    });
  });

  it('karar ve kaldırma takibi', () => {
    expect(parseDecision(form({ decision: 'CONFIRMED', note: 'Kart sayfası kopyası.' }))).toEqual({
      ok: true,
      value: { decision: 'CONFIRMED', note: 'Kart sayfası kopyası.' },
    });
    expect(parseDecision(form({ decision: 'BAN', note: 'x'.repeat(2001) }))).toEqual({
      ok: false,
      fields: { decision: 'invalid_type', note: 'too_big' },
    });
    expect(parseTakedown(form({ status: 'DONE', note: 'Kaldırıldı.' }))).toEqual({
      ok: true,
      value: { status: 'DONE', note: 'Kaldırıldı.' },
    });
    expect(parseTakedown(form({ status: 'NONE', note: '' }))).toEqual({
      ok: false,
      fields: { status: 'invalid_type', note: 'too_small' },
    });
  });
});
