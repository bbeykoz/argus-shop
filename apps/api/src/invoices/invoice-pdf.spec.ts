import { writeFileSync } from 'node:fs';
import { createTranslator } from '@argus/i18n';
import { describe, expect, it } from 'vitest';
import { invoiceDocument, renderInvoicePdf, type InvoiceView } from './invoice-pdf.js';

const ORDER = '0193a5b2-7c1e-7f00-8a00-000000000010';
const view = (over: Partial<InvoiceView> = {}): InvoiceView => ({
  market: 'TR',
  locale: 'tr',
  timeZone: 'Europe/Istanbul',
  number: 'ARG2027000000001',
  issuedAt: new Date('2027-02-01T01:00:00Z'),
  period: '2027-01',
  currency: 'TRY',
  vatRateBps: 2_000,
  netMinor: 12_500n,
  vatMinor: 2_500n,
  grossMinor: 15_000n,
  issuer: {
    name: 'Argus Elektronik Ticaret A.Ş.',
    taxId: '0000000000',
    taxOffice: 'Kadıköy VD',
    vatNumber: null,
    address: 'Moda Cd. 1, 34710 İstanbul, TR',
    email: 'fatura@argus.example',
  },
  recipient: {
    name: 'Ayşe Yılmaz',
    taxId: '10000000146',
    taxOffice: null,
    vatNumber: null,
    address: null,
  },
  lines: [
    {
      kind: 'COMMISSION' as const,
      reference: ORDER,
      description: 'Yeşil kazak',
      day: '2027-01-05',
      netMinor: 10_000n,
      vatMinor: 2_000n,
      grossMinor: 12_000n,
    },
    {
      kind: 'COMMISSION' as const,
      reference: ORDER,
      description: 'Ayakkabı',
      day: '2027-01-09',
      netMinor: 2_500n,
      vatMinor: 500n,
      grossMinor: 3_000n,
    },
  ],
  ...over,
});

/** `INVOICE_PDF_OUT=/yol` verilirse örnek PDF'ler göz kontrolü için yazılır. */
const out = process.env.INVOICE_PDF_OUT;

describe('fatura belgesi', () => {
  it('TR: başlık, numara, yerel tarih, tutarlar ve kimlik bilgileri', () => {
    const doc = invoiceDocument(view(), createTranslator('tr'));
    expect(doc.title).toBe('FATURA');
    expect(doc.meta).toEqual([
      ['Fatura no', 'ARG2027000000001'],
      ['Düzenleme tarihi', '01.02.2027'],
      ['Dönem', '01.2027'],
    ]);
    expect(doc.issuer).toEqual([
      'Argus Elektronik Ticaret A.Ş.',
      'Moda Cd. 1, 34710 İstanbul, TR',
      'Vergi dairesi: Kadıköy VD',
      'Vergi / T.C. kimlik no: 0000000000',
      'fatura@argus.example',
    ]);
    expect(doc.recipient).toEqual(['Ayşe Yılmaz', 'Vergi / T.C. kimlik no: 10000000146']);
    expect(doc.columns).toEqual(['Tarih', 'Açıklama', 'Tutar', 'KDV', 'Toplam']);
    expect(doc.rows[0]).toEqual({
      cells: ['05.01.2027', 'Yeşil kazak', '₺100,00', '₺20,00', '₺120,00'],
      reference: `Sipariş: tr_${ORDER}`,
    });
    expect(doc.totals).toEqual([
      ['Mal / hizmet toplamı', '₺125,00'],
      ['Hesaplanan KDV (%20)', '₺25,00'],
      ['Ödenecek tutar', '₺150,00'],
    ]);
    expect(doc.pageLabel(1, 3)).toBe('Sayfa 1 / 3');
    expect(doc.notes).toHaveLength(2);
  });

  it('doping satırı alım numarasıyla; yalnızca dopingse komisyon notu yok', () => {
    const doc = invoiceDocument(
      view({
        lines: [
          {
            kind: 'PROMOTION',
            reference: ORDER,
            description: 'Vitrin (7 gün) – Yeşil kazak',
            day: '2027-01-12',
            netMinor: 20_750n,
            vatMinor: 4_150n,
            grossMinor: 24_900n,
          },
        ],
      }),
      createTranslator('tr'),
    );
    expect(doc.rows[0]?.reference).toBe(`Doping alımı: tr_${ORDER}`);
    expect(doc.notes).toEqual([expect.stringContaining('Doping ve vitrin')]);
  });

  it('abonelik satırı abonelik numarasıyla ve iade notuyla', () => {
    const doc = invoiceDocument(
      view({
        lines: [
          {
            kind: 'SUBSCRIPTION',
            reference: ORDER,
            description: 'Mağaza aboneliği: Galeri (1 ay)',
            day: '2027-01-12',
            netMinor: 124_917n,
            vatMinor: 24_983n,
            grossMinor: 149_900n,
          },
        ],
      }),
      createTranslator('tr'),
    );
    expect(doc.rows[0]?.reference).toBe(`Abonelik alımı: tr_${ORDER}`);
    expect(doc.notes).toEqual(['Mağaza aboneliği ücreti iade edilmez.']);
  });

  it('BG: Bulgarca belge, avro biçimi', () => {
    const doc = invoiceDocument(
      view({
        market: 'BG',
        locale: 'bg',
        timeZone: 'Europe/Sofia',
        number: '0000000001',
        currency: 'EUR',
        recipient: {
          name: 'Иван Петров',
          taxId: '9001151230',
          taxOffice: null,
          vatNumber: 'BG123456789',
          address: 'ул. Витоша 1, 1000 София, BG',
        },
      }),
      createTranslator('bg'),
    );
    expect(doc.title).toBe('ФАКТУРА');
    expect(doc.recipient).toEqual([
      'Иван Петров',
      'ул. Витоша 1, 1000 София, BG',
      'ЕИК / ЕГН: 9001151230',
      'ДДС номер: BG123456789',
    ]);
    expect(doc.totals[2]).toEqual(['Сума за плащане', expect.stringMatching(/^150,00\s€$/)]);
  });
});

describe('fatura PDF', () => {
  it('yazı tipi gömülü; uzun liste sayfalara bölünür', async () => {
    const short = await renderInvoicePdf(invoiceDocument(view(), createTranslator('tr')), {
      createdAt: new Date('2027-02-01T01:00:00Z'),
    });
    const text = Buffer.from(short).toString('latin1');
    expect(text.startsWith('%PDF-')).toBe(true);
    expect(text).toContain('NotoSans');
    expect(text).toContain('/FontFile2');
    expect(text.match(/\/Type \/Page\b/g)).toHaveLength(1);

    const many = Array.from({ length: 120 }, (_, i) => ({
      ...view().lines[0]!,
      description: `Сезонна стока № ${i + 1} — дълго описание, което може да се пренесе на нов ред`,
    }));
    const bg = view({
      market: 'BG',
      locale: 'bg',
      timeZone: 'Europe/Sofia',
      currency: 'EUR',
      number: '0000000002',
      lines: many,
    });
    const long = await renderInvoicePdf(invoiceDocument(bg, createTranslator('bg')), {
      createdAt: new Date('2027-02-01T01:00:00Z'),
    });
    const pages =
      Buffer.from(long)
        .toString('latin1')
        .match(/\/Type \/Page\b/g) ?? [];
    expect(pages.length).toBeGreaterThan(2);
    if (out) {
      writeFileSync(`${out}/invoice-tr.pdf`, short);
      writeFileSync(`${out}/invoice-bg.pdf`, long);
    }
  });
});
