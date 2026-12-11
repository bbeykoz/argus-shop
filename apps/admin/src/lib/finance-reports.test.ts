import { describe, expect, it } from 'vitest';
import { hasPending, isReportOf, parseReportForm, type ReportItem } from './finance-reports';

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};

describe('rapor formu', () => {
  it('tür ve dönem', () => {
    expect(parseReportForm(form({ kind: 'COMMISSION' }))).toEqual({
      ok: true,
      request: { kind: 'COMMISSION' },
    });
    expect(
      parseReportForm(form({ kind: 'SETTLEMENT', from: '2026-12-01', to: ' 2026-12-11 ' })),
    ).toEqual({
      ok: true,
      request: { kind: 'SETTLEMENT', from: '2026-12-01', to: '2026-12-11' },
    });
    expect(parseReportForm(form({ kind: 'DAC7', year: '2026', from: 'x' }))).toEqual({
      ok: true,
      request: { kind: 'DAC7', year: 2026 },
    });
  });

  it('hatalı alanlar', () => {
    expect(parseReportForm(form({ kind: 'OTHER' }))).toEqual({ ok: false, field: 'kind' });
    expect(parseReportForm(form({ kind: 'COMMISSION', from: '01.12.2026' }))).toEqual({
      ok: false,
      field: 'from',
    });
    expect(parseReportForm(form({ kind: 'COMMISSION', to: 'dün' }))).toEqual({
      ok: false,
      field: 'to',
    });
    expect(parseReportForm(form({ kind: 'DAC7', year: '20x6' }))).toEqual({
      ok: false,
      field: 'year',
    });
  });

  it('kimlik ve bekleyen rapor', () => {
    const id = '0193a5b2-7c1e-7f00-8a00-0123456789ab';
    expect(isReportOf(`tr_${id}`, 'TR')).toBe(true);
    expect(isReportOf(`bg_${id}`, 'TR')).toBe(false);
    const item = { status: 'DONE' } as ReportItem;
    expect(hasPending([item])).toBe(false);
    expect(hasPending([item, { ...item, status: 'PENDING' }])).toBe(true);
  });
});
