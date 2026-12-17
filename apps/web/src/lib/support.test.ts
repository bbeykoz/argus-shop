import { describe, expect, it } from 'vitest';
import {
  attachmentProblem,
  categoryParam,
  dayRange,
  isTicketId,
  pageParam,
  statusTone,
  systemMessage,
  ticketListView,
} from './support';

const limits = { max: 5, imageMaxBytes: 100, pdfMaxBytes: 200 };

describe('support helpers', () => {
  it('ek türünü ve boyutunu denetler', () => {
    expect(attachmentProblem({ type: 'image/png', size: 100 }, limits)).toBeNull();
    expect(attachmentProblem({ type: 'image/png', size: 101 }, limits)).toBe('size');
    expect(attachmentProblem({ type: 'application/pdf', size: 150 }, limits)).toBeNull();
    expect(attachmentProblem({ type: 'application/pdf', size: 201 }, limits)).toBe('size');
    expect(attachmentProblem({ type: 'video/mp4', size: 1 }, limits)).toBe('type');
  });

  it('kimlik, görünüm, sayfa ve konu parametreleri', () => {
    expect(isTicketId('tr_0190a000-0000-7000-8000-000000000001')).toBe(true);
    expect(isTicketId('../x')).toBe(false);
    expect(ticketListView('closed')).toBe('closed');
    expect(ticketListView('x')).toBe('open');
    expect(pageParam('3')).toBe(3);
    expect(pageParam('-1')).toBe(0);
    expect(pageParam(undefined)).toBe(0);
    expect(categoryParam('ORDER')).toBe('ORDER');
    expect(categoryParam('HACK')).toBeUndefined();
  });

  it('sistem iletisi ve durum tonu', () => {
    expect(systemMessage('closedAuto')).toBe('closedAuto');
    expect(systemMessage('<b>')).toBeNull();
    expect(statusTone('PENDING_USER')).toBe('accent');
    expect(statusTone('OPEN')).toBe('trust');
    expect(statusTone('CLOSED')).toBe('neutral');
  });

  it('ardışık günleri aralık olarak gösterir', () => {
    expect(dayRange([3, 1, 2, 4, 5])).toEqual({ from: 1, to: 5 });
    expect(dayRange([1, 3])).toBeNull();
    expect(dayRange([])).toBeNull();
  });
});
