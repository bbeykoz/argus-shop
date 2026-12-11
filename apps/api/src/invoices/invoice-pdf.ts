import { fileURLToPath } from 'node:url';
import { formatDate, formatMoney, type Translator } from '@argus/i18n';
import { encodeId, type Currency, type Locale, type Market } from '@argus/types';
import PDFDocument from 'pdfkit';

/** Kiril ve Türkçe karakterleri tam kapsayan gömülü yazı tipi (Noto Sans, OFL-1.1). */
const FONTS = {
  regular: fileURLToPath(new URL('../../assets/fonts/NotoSans-Regular.ttf', import.meta.url)),
  bold: fileURLToPath(new URL('../../assets/fonts/NotoSans-Bold.ttf', import.meta.url)),
};

export interface InvoiceParty {
  readonly name: string;
  readonly taxId: string | null;
  readonly taxOffice: string | null;
  readonly vatNumber: string | null;
  readonly address: string | null;
}

/** PDF'e giden her şey çözülmüş hâlde (kişisel veriler servis tarafından açılır). */
export interface InvoiceView {
  readonly market: Market;
  readonly locale: Locale;
  readonly timeZone: string;
  readonly number: string;
  readonly issuedAt: Date;
  readonly period: string;
  readonly currency: Currency;
  readonly vatRateBps: number;
  readonly netMinor: bigint;
  readonly vatMinor: bigint;
  readonly grossMinor: bigint;
  readonly issuer: InvoiceParty & { readonly email: string };
  readonly recipient: InvoiceParty;
  readonly lines: readonly {
    readonly kind: 'COMMISSION' | 'PROMOTION' | 'SUBSCRIPTION';
    /** Komisyonda sipariş, dopingde satın alma kimliği. */
    readonly reference: string;
    readonly description: string;
    readonly day: string;
    readonly netMinor: bigint;
    readonly vatMinor: bigint;
    readonly grossMinor: bigint;
  }[];
}

/** Belgenin metin içeriği; düzen `renderInvoicePdf`'te. Ayrı tutuldu: içerik test edilebilir. */
export interface InvoiceDocument {
  readonly title: string;
  readonly meta: readonly (readonly [string, string])[];
  readonly issuer: readonly string[];
  readonly recipientTitle: string;
  readonly recipient: readonly string[];
  /** Tarih, açıklama, net, KDV, toplam */
  readonly columns: readonly string[];
  /** Hücreler sütun sırasıyla; `reference` açıklamanın altında küçük yazılır (sipariş / alım no). */
  readonly rows: readonly { readonly cells: readonly string[]; readonly reference: string }[];
  readonly totals: readonly (readonly [string, string])[];
  readonly notes: readonly string[];
  readonly pageLabel: (page: number, pages: number) => string;
}

function partyLines(t: Translator, party: InvoiceParty): string[] {
  return [
    party.name,
    ...(party.address ? [party.address] : []),
    ...(party.taxOffice ? [`${t('payment.invoice.taxOffice')}: ${party.taxOffice}`] : []),
    ...(party.taxId ? [`${t('payment.invoice.taxId')}: ${party.taxId}`] : []),
    ...(party.vatNumber ? [`${t('payment.invoice.vatNumber')}: ${party.vatNumber}`] : []),
  ];
}

/** `yyyy-aa-gg` yerel gün → gg.aa.yyyy (öğlen UTC: saat dilimi günü değiştirmez). */
const localDay = (day: string, locale: Locale) =>
  formatDate(new Date(`${day}T12:00:00Z`), locale, 'UTC');

export function invoiceDocument(view: InvoiceView, t: Translator): InvoiceDocument {
  const money = (amount: bigint) =>
    formatMoney({ amountMinor: Number(amount), currency: view.currency }, view.locale);
  const rate = (view.vatRateBps / 100).toLocaleString(view.locale);
  const [year, month] = view.period.split('-');
  return {
    title: t('payment.invoice.title'),
    meta: [
      [t('payment.invoice.number'), view.number],
      [t('payment.invoice.date'), formatDate(view.issuedAt, view.locale, view.timeZone)],
      [t('payment.invoice.period'), `${month}.${year}`],
    ],
    issuer: [...partyLines(t, view.issuer), view.issuer.email],
    recipientTitle: t('payment.invoice.recipient'),
    recipient: partyLines(t, view.recipient),
    columns: [
      t('payment.invoice.columns.date'),
      t('payment.invoice.columns.description'),
      t('payment.invoice.columns.net'),
      t('payment.invoice.columns.vat'),
      t('payment.invoice.columns.gross'),
    ],
    rows: view.lines.map((line) => ({
      cells: [
        localDay(line.day, view.locale),
        line.description,
        money(line.netMinor),
        money(line.vatMinor),
        money(line.grossMinor),
      ],
      reference: `${t(REFERENCE_LABELS[line.kind])}: ${encodeId(view.market, line.reference)}`,
    })),
    totals: [
      [t('payment.invoice.totals.net'), money(view.netMinor)],
      [t('payment.invoice.totals.vat', { rate }), money(view.vatMinor)],
      [t('payment.invoice.totals.gross'), money(view.grossMinor)],
    ],
    notes: [
      ...(view.lines.some((l) => l.kind === 'COMMISSION')
        ? [t('payment.invoice.notes.service'), t('payment.invoice.notes.vatIncluded')]
        : []),
      ...(view.lines.some((l) => l.kind === 'PROMOTION')
        ? [t('payment.invoice.notes.promotion')]
        : []),
      ...(view.lines.some((l) => l.kind === 'SUBSCRIPTION')
        ? [t('payment.invoice.notes.subscription')]
        : []),
    ],
    pageLabel: (page, pages) => t('payment.invoice.page', { page, pages }),
  };
}

/** Satır türüne göre referans etiketi: sipariş, doping alımı, abonelik alımı. */
const REFERENCE_LABELS = {
  COMMISSION: 'payment.invoice.columns.order',
  PROMOTION: 'payment.invoice.columns.purchase',
  SUBSCRIPTION: 'payment.invoice.columns.subscription',
} as const;

const PAGE = { width: 595.28, height: 841.89, margin: 40 };
const CONTENT = PAGE.width - PAGE.margin * 2;
/** Sütun genişlikleri: tarih, açıklama (kalan), net, KDV, toplam (son üçü sağa yaslı). */
const WIDTHS = [64, CONTENT - 64 - 84 - 72 - 84, 84, 72, 84] as const;
const AMOUNT_FROM = 2;
const ROW_GAP = 5;
/** Sayfa numarası için alt boşluk. */
const FOOTER = 24;

/**
 * Fatura PDF'i (A4). Yazı tipi gömülü, metin seçilebilir. Satırlar sayfaya sığmazsa yeni
 * sayfada sütun başlığı tekrarlanır; sayfa numaraları en sonda yazılır.
 */
export function renderInvoicePdf(doc: InvoiceDocument, info: { readonly createdAt: Date }) {
  return new Promise<Uint8Array>((resolve, reject) => {
    const pdf = new PDFDocument({
      size: 'A4',
      margin: PAGE.margin,
      bufferPages: true,
      info: { Title: doc.title, Producer: 'Argus', Creator: 'Argus', CreationDate: info.createdAt },
    });
    const chunks: Buffer[] = [];
    pdf.on('data', (chunk: Buffer) => chunks.push(chunk));
    pdf.on('end', () => resolve(new Uint8Array(Buffer.concat(chunks))));
    pdf.on('error', reject);
    pdf.registerFont('regular', FONTS.regular);
    pdf.registerFont('bold', FONTS.bold);
    const bottom = PAGE.height - PAGE.margin - FOOTER;

    // Başlık: solda düzenleyen, sağda belge türü ve künye (etiket | değer).
    const top = PAGE.margin;
    pdf
      .font('bold')
      .fontSize(11)
      .text(doc.issuer[0] ?? '', PAGE.margin, top, { width: 280 });
    pdf.font('regular').fontSize(8.5);
    for (const line of doc.issuer.slice(1)) pdf.text(line, { width: 280 });
    const leftEnd = pdf.y;
    const metaX = PAGE.margin + CONTENT - 230;
    pdf.font('bold').fontSize(20).text(doc.title, metaX, top, { width: 230, align: 'right' });
    let y = pdf.y + 2;
    pdf.fontSize(9);
    for (const [label, value] of doc.meta) {
      pdf.font('regular').text(label, metaX, y, { width: 110, align: 'right' });
      pdf.font('bold').text(value, metaX + 116, y, { width: 114, align: 'right' });
      y += 13;
    }
    pdf.x = PAGE.margin;
    pdf.y = Math.max(leftEnd, y) + 18;

    // Alıcı.
    pdf.font('bold').fontSize(9).text(doc.recipientTitle, PAGE.margin, pdf.y);
    pdf.font('regular').fontSize(9);
    for (const line of doc.recipient) pdf.text(line, { width: 320 });
    pdf.moveDown(1.2);

    const cellOptions = (i: number) => ({
      width: (WIDTHS[i] ?? 60) - 6,
      align: i >= AMOUNT_FROM ? ('right' as const) : ('left' as const),
    });
    const header = () => {
      const rowY = pdf.y;
      let x = PAGE.margin;
      pdf.font('bold').fontSize(8);
      doc.columns.forEach((cell, i) => {
        pdf.text(cell, x, rowY, cellOptions(i));
        x += WIDTHS[i] ?? 60;
      });
      const lineY = rowY + 13;
      pdf
        .moveTo(PAGE.margin, lineY)
        .lineTo(PAGE.margin + CONTENT, lineY)
        .lineWidth(0.5)
        .stroke();
      pdf.x = PAGE.margin;
      pdf.y = lineY + ROW_GAP;
    };
    const rowHeight = (row: InvoiceDocument['rows'][number]) => {
      pdf.font('regular').fontSize(8);
      const text = pdf.heightOfString(row.cells[1] ?? '', cellOptions(1));
      pdf.fontSize(6.5);
      return text + pdf.heightOfString(row.reference, cellOptions(1)) + 1;
    };

    header();
    for (const row of doc.rows) {
      const height = rowHeight(row);
      if (pdf.y + height > bottom) {
        pdf.addPage();
        header();
      }
      const rowY = pdf.y;
      let x = PAGE.margin;
      pdf.font('regular').fontSize(8);
      row.cells.forEach((cell, i) => {
        pdf.text(cell, x, rowY, cellOptions(i));
        if (i === 1) {
          pdf
            .fontSize(6.5)
            .fillColor('#666666')
            .text(row.reference, x, pdf.y + 1, cellOptions(1));
          pdf.fontSize(8).fillColor('black');
        }
        x += WIDTHS[i] ?? 60;
      });
      pdf.x = PAGE.margin;
      pdf.y = rowY + height + ROW_GAP;
    }

    // Toplamlar ve notlar.
    if (pdf.y + 90 > bottom) pdf.addPage();
    pdf
      .moveTo(PAGE.margin, pdf.y)
      .lineTo(PAGE.margin + CONTENT, pdf.y)
      .lineWidth(0.5)
      .stroke();
    y = pdf.y + 8;
    doc.totals.forEach(([label, value], i) => {
      pdf.font(i === doc.totals.length - 1 ? 'bold' : 'regular').fontSize(9);
      pdf.text(label, PAGE.margin + CONTENT - 330, y, { width: 220, align: 'right' });
      pdf.text(value, PAGE.margin + CONTENT - 104, y, { width: 104, align: 'right' });
      y += 14;
    });
    pdf.font('regular').fontSize(8);
    pdf.text(doc.notes.join('\n'), PAGE.margin, y + 16, { width: CONTENT });

    // Sayfa numaraları: alt kenar boşluğu geçici kaldırılır (yoksa pdfkit yeni sayfa açar).
    const range = pdf.bufferedPageRange();
    for (let i = 0; i < range.count; i += 1) {
      pdf.switchToPage(range.start + i);
      const margin = pdf.page.margins.bottom;
      pdf.page.margins.bottom = 0;
      pdf
        .font('regular')
        .fontSize(7.5)
        .fillColor('#666666')
        .text(doc.pageLabel(i + 1, range.count), PAGE.margin, PAGE.height - PAGE.margin - 8, {
          width: CONTENT,
          align: 'center',
          lineBreak: false,
        });
      pdf.page.margins.bottom = margin;
    }
    pdf.end();
  });
}
