import { describe, expect, it } from 'vitest';
import { highlight, latestOnly, suggestGroups } from './suggest';

const data = {
  categories: [
    {
      id: 'c1',
      name: 'Mercedes-Benz',
      slug: 'mercedes-benz',
      parents: ['Vasıta', 'Otomobil'],
      path: ['vasita', 'otomobil', 'mercedes-benz'],
    },
    { id: 'c2', name: 'Merkez Ofis', slug: 'merkez-ofis', parents: [], path: ['merkez-ofis'] },
  ],
  queries: ['mercedes', 'mercedes parça', 'mercedes yedek parça'],
};

describe('suggestGroups', () => {
  it('önce arama önerileri, sonra kategoriler; bağlantılar iç yol', () => {
    const groups = suggestGroups(data);
    expect(groups.map((g) => g.kind)).toEqual(['query', 'category']);
    expect(groups[0]!.items[0]).toEqual({
      label: 'mercedes',
      href: { pathname: '/search', query: { q: 'mercedes' } },
    });
    expect(groups[1]!.items[0]).toEqual({
      label: 'Mercedes-Benz',
      hint: 'Vasıta › Otomobil',
      href: {
        pathname: '/[...path]',
        params: { path: ['vasita', 'otomobil', 'mercedes-benz'] },
      },
    });
    expect(groups[1]!.items[1]!.hint).toBeUndefined();
  });

  it('boş grup çıkmaz; boş veri boş liste', () => {
    expect(suggestGroups({ categories: [], queries: [] })).toEqual([]);
    expect(suggestGroups({ categories: [], queries: ['a'] }).map((g) => g.kind)).toEqual(['query']);
  });
});

describe('highlight', () => {
  it('eşleşen baş parçayı ayırır', () => {
    expect(highlight('Mercedes Benz', 'merc')).toEqual([
      { text: 'Merc', match: true },
      { text: 'edes Benz', match: false },
    ]);
  });

  it('Türkçe harf ve aksan farkı önemsiz', () => {
    expect(highlight('İstanbul', 'ist')[0]).toEqual({ text: 'İst', match: true });
    expect(highlight('Kadıköy', 'kadikoy')).toEqual([{ text: 'Kadıköy', match: true }]);
  });

  it('ortadaki eşleşme; eşleşme yoksa tek parça', () => {
    expect(highlight('Yedek parça', 'parca')).toEqual([
      { text: 'Yedek ', match: false },
      { text: 'parça', match: true },
    ]);
    expect(highlight('Clio', 'golf')).toEqual([{ text: 'Clio', match: false }]);
    expect(highlight('Clio', '  ')).toEqual([{ text: 'Clio', match: false }]);
  });
});

describe('latestOnly', () => {
  it('kutu boşaltılınca (cancel) uçuştaki yanıt reddedilir', () => {
    const gate = latestOnly<string>();
    const pending = gate.next();
    gate.cancel();
    expect(gate.accept(pending, 'eski')).toBeUndefined();
  });

  it('yalnızca en son isteğin yanıtını geçirir (eski yanıt yenisini ezmez)', () => {
    const gate = latestOnly<string>();
    const first = gate.next();
    const second = gate.next();
    expect(gate.accept(second, 'yeni')).toBe('yeni');
    expect(gate.accept(first, 'eski')).toBeUndefined();
  });
});
