import { createTranslator } from '@argus/i18n';
import { adsReport } from './ads-report.js';

const id = (n: number) => `0193a5b2-7c1e-7f00-8a00-${String(n).padStart(12, '0')}`;

describe('adsReport', () => {
  it('kampanya özeti ve günlük ayrıntı; tıklama oranı ve toplam', async () => {
    const db = {
      $queryRaw: vi.fn(async () => [
        { day: '2027-01-05', campaignId: id(1), slot: 'HOME_TOP', impressions: 100, clicks: 4 },
        { day: '2027-01-06', campaignId: id(1), slot: 'HOME_TOP', impressions: 100, clicks: 0 },
        { day: '2027-01-06', campaignId: id(2), slot: 'SITE_POPUP', impressions: 0, clicks: 0 },
      ]),
      adCampaign: {
        findMany: vi.fn(async () => [
          {
            id: id(1),
            name: 'Bahar',
            advertiser: 'Örnek A.Ş.',
            payer: 'Ajans',
            contractRef: 'RK-1',
          },
        ]),
      },
    };
    const output = await adsReport({
      db: db as never,
      market: 'TR',
      locale: 'tr',
      t: createTranslator('tr'),
      fromDay: '2027-01-01',
      toDay: '2027-01-31',
      timeZone: 'Europe/Istanbul',
    });
    const [summary, detail] = output.sheets;
    expect(output.rowCount).toBe(2);
    expect(summary!.name).toBe('Kampanyalar');
    expect(summary!.rows[0]).toEqual(['Bahar', 'Örnek A.Ş.', 'Ajans', 'RK-1', 200, 4, 0.02]);
    // Adı bulunamayan kampanya genel kimliğiyle; gösterimsiz oran boş.
    expect(summary!.rows[1]).toEqual([`tr_${id(2)}`, null, null, null, 0, 0, null]);
    expect(summary!.rows[2]).toEqual(['Toplam', null, null, null, 200, 4, 0.02]);
    expect(detail!.rows[0]).toEqual(['2027-01-05', 'Bahar', 'Ana sayfa bandı', 100, 4, 0.04]);
    expect(detail!.rows[2]![2]).toBe('Site açılış pop-up');
  });
});
