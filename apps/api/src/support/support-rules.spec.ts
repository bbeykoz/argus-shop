import { getMarketConfig } from '@argus/config';
import { describe, expect, it } from 'vitest';
import {
  autoCloseBefore,
  isPdf,
  maxBytesFor,
  respondBy,
  supportFileKind,
  supportFilePrefix,
  supportUploadPrefix,
  ticketReference,
  withinHours,
} from './support-rules.js';

const config = getMarketConfig('TR').support;
const hours = { enabled: true, days: [1, 2, 3, 4, 5], from: '09:00', to: '18:00' };

describe('support rules', () => {
  it('dosya türünü görsel veya PDF olarak ayırır', () => {
    expect(supportFileKind('image/png')).toBe('IMAGE');
    expect(supportFileKind('application/pdf')).toBe('PDF');
    expect(supportFileKind('video/mp4')).toBeNull();
    expect(maxBytesFor('IMAGE', config.attachments)).toBe(config.attachments.imageMaxBytes);
    expect(maxBytesFor('PDF', config.attachments)).toBe(config.attachments.pdfMaxBytes);
  });

  it('PDF imzasını baş baytlardan tanır', () => {
    expect(isPdf(new TextEncoder().encode('%PDF-1.7'))).toBe(true);
    expect(isPdf(new TextEncoder().encode('<html>'))).toBe(false);
    expect(isPdf(new Uint8Array())).toBe(false);
  });

  it('yükleme ve kalıcı önekleri market ve kullanıcıya göre', () => {
    expect(supportUploadPrefix('BG', 'u1')).toBe('uploads/support/bg/u1/');
    expect(supportFilePrefix('TR', 'u1')).toBe('support/tr/u1/');
  });

  it('yanıt süresi ilk yanıtsız iletiden işler', () => {
    const now = new Date('2027-02-10T10:00:00Z');
    expect(respondBy(null, config, now)).toEqual(
      new Date(now.getTime() + config.firstResponseHours * 3_600_000),
    );
    const earlier = new Date('2027-02-09T10:00:00Z');
    expect(respondBy(earlier, config, now)).toBe(earlier);
    expect(autoCloseBefore(config, now)).toEqual(
      new Date(now.getTime() - config.autoCloseDays * 86_400_000),
    );
  });

  it('talep numarasını altı haneyle gösterir', () => {
    expect(ticketReference(42)).toBe('D-000042');
    expect(ticketReference(1_234_567)).toBe('D-1234567');
  });

  it('çalışma saatini market saat diliminde denetler', () => {
    // 2027-02-10 Çarşamba; İstanbul UTC+3.
    expect(withinHours(new Date('2027-02-10T06:00:00Z'), 'Europe/Istanbul', hours)).toBe(true);
    expect(withinHours(new Date('2027-02-10T05:59:00Z'), 'Europe/Istanbul', hours)).toBe(false);
    // Bitiş hariç: 18:00 kapalı.
    expect(withinHours(new Date('2027-02-10T15:00:00Z'), 'Europe/Istanbul', hours)).toBe(false);
    // Cumartesi kapalı.
    expect(withinHours(new Date('2027-02-13T10:00:00Z'), 'Europe/Istanbul', hours)).toBe(false);
    // Sofya kışın UTC+2: aynı an orada 08:30.
    expect(withinHours(new Date('2027-02-10T06:30:00Z'), 'Europe/Sofia', hours)).toBe(false);
    expect(
      withinHours(new Date('2027-02-14T10:00:00Z'), 'Europe/Sofia', { ...hours, days: [7] }),
    ).toBe(true);
  });
});
