import { encodeId } from '@argus/types';
import { describe, expect, it } from 'vitest';
import { arbitrationView, isDisputeOf, parseDecisionForm } from './disputes';

const form = (entries: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.set(key, value);
  return data;
};

describe('hakem karar formu', () => {
  it('kısmi iadede tutar ana birimden alt birime; geri gönderim yalnızca tam iade dışında', () => {
    expect(
      parseDecisionForm(
        form({ outcome: 'PARTIAL_REFUND', refund: '300,50', sendBack: 'on', reason: ' Gerekçe ' }),
      ),
    ).toEqual({
      ok: true,
      body: { outcome: 'PARTIAL_REFUND', refundMinor: 30_050, sendBack: true, reason: 'Gerekçe' },
    });
    expect(
      parseDecisionForm(form({ outcome: 'FULL_REFUND', sendBack: 'on', reason: 'Gerekçe' })),
    ).toEqual({ ok: true, body: { outcome: 'FULL_REFUND', sendBack: false, reason: 'Gerekçe' } });
  });

  it('eksik veya bozuk alanlar', () => {
    expect(parseDecisionForm(form({}))).toEqual({
      ok: false,
      fields: { outcome: 'invalid_value', reason: 'too_small' },
    });
    expect(
      parseDecisionForm(form({ outcome: 'PARTIAL_REFUND', refund: '12,345', reason: 'x' })),
    ).toEqual({ ok: false, fields: { refund: 'invalid_format' } });
    expect(parseDecisionForm(form({ outcome: 'PARTIAL_REFUND', reason: 'x' }))).toEqual({
      ok: false,
      fields: { refund: 'too_small' },
    });
  });

  it('kuyruk görünümü ve kimliğin marketi', () => {
    expect(arbitrationView('decided')).toBe('decided');
    expect(arbitrationView('x')).toBe('open');
    const id = encodeId('TR', '0193a5b2-7c1e-7f00-8a00-000000000001');
    expect(isDisputeOf(id, 'TR')).toBe(true);
    expect(isDisputeOf(id, 'BG')).toBe(false);
  });
});
