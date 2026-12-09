import { encodeId } from '@argus/types';
import { describe, expect, it } from 'vitest';
import { chronological, isOrderOf, mediationView, type ChatMessage } from './mediation';

const message = (id: string): ChatMessage => ({
  id,
  side: 'BUYER',
  mine: false,
  body: id,
  systemCode: null,
  warnings: [],
  redacted: false,
  createdAt: '2026-12-10T10:00:00.000Z',
});

describe('aracılı devir', () => {
  it('kuyruk görünümü: varsayılan açık işler', () => {
    expect(mediationView('mine')).toBe('mine');
    expect(mediationView('open')).toBe('open');
    expect(mediationView(undefined)).toBe('open');
    expect(mediationView(['mine'])).toBe('open');
  });

  it('sipariş kimliği market denetimi', () => {
    const id = encodeId('TR', '0193a5b2-7c1e-7f00-8a00-000000000001');
    expect(isOrderOf(id, 'TR')).toBe(true);
    expect(isOrderOf(id, 'BG')).toBe(false);
    expect(isOrderOf('bozuk', 'TR')).toBe(false);
  });

  it('sohbet eskiden yeniye', () => {
    const page = {
      open: true,
      items: [message('c'), message('b'), message('a')],
      nextBefore: null,
    };
    expect(chronological(page).map((m) => m.id)).toEqual(['a', 'b', 'c']);
    expect(page.items[0]?.id).toBe('c');
  });
});
