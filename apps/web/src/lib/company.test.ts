import { marketDefaults } from '@argus/config';
import { describe, expect, it } from 'vitest';
import { companyRows, socialAccounts } from './company';

describe('şirket bilgileri', () => {
  const empty = marketDefaults('TR').company;

  it('doldurulmamış bilgi ve hesap gösterilmez', () => {
    expect(companyRows(empty)).toEqual([]);
    expect(socialAccounts(empty)).toEqual([]);
  });

  it('dolu alanlar sırasıyla gelir', () => {
    const company = {
      ...empty,
      legalName: 'Örnek A.Ş.',
      phone: '  ',
      email: 'destek@example.com',
      social: { ...empty.social, x: 'https://x.com/ornek' },
    };
    expect(companyRows(company)).toEqual([
      { field: 'legalName', value: 'Örnek A.Ş.' },
      { field: 'email', value: 'destek@example.com' },
    ]);
    expect(socialAccounts(company)).toEqual([{ name: 'x', url: 'https://x.com/ornek' }]);
  });
});
