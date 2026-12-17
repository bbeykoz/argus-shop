import { describe, expect, it } from 'vitest';
import {
  deskCategory,
  deskPriority,
  deskQuery,
  deskView,
  isTicketOf,
  priorityTone,
  systemMessage,
} from './support';

describe('support desk helpers', () => {
  it('görünüm, konu ve öncelik parametreleri', () => {
    expect(deskView('mine')).toBe('mine');
    expect(deskView('x')).toBe('unassigned');
    expect(deskCategory('PAYMENT')).toBe('PAYMENT');
    expect(deskCategory('x')).toBeUndefined();
    expect(deskPriority('URGENT')).toBe('URGENT');
    expect(deskPriority(undefined)).toBeUndefined();
  });

  it('kuyruk sorgusu varsayılanları yazmaz', () => {
    expect(deskQuery('open', undefined, 0)).toBe('view=open');
    expect(deskQuery('closed', 'ORDER', 2)).toBe('view=closed&category=ORDER&page=2');
  });

  it('talep kimliği markete göre; sistem iletisi ve öncelik tonu', () => {
    expect(isTicketOf('tr_0190a000-0000-7000-8000-000000000001', 'TR')).toBe(true);
    expect(isTicketOf('bg_0190a000-0000-7000-8000-000000000001', 'TR')).toBe(false);
    expect(systemMessage('closedAuto')).toBe('closedAuto');
    expect(systemMessage('x')).toBeNull();
    expect(priorityTone('URGENT')).toBe('accent');
    expect(priorityTone('HIGH')).toBe('primary');
    expect(priorityTone('LOW')).toBe('neutral');
  });
});
