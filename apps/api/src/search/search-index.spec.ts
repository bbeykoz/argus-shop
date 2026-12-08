import { aliasName, BG_LATIN_MAPPINGS, indexSettings, versionedName } from './search-index.js';

describe('dizin adları', () => {
  it('takma ad ve sürümlü ad', () => {
    expect(aliasName('argus', 'TR')).toBe('argus-listings-tr');
    expect(versionedName('argus', 'BG', new Date('2026-12-08T12:30:45.123Z'))).toBe(
      'argus-listings-bg-20261208123045123',
    );
  });
});

describe('analizör ayarları', () => {
  it('Bulgarca resmî transliterasyon: küçük ve büyük harf', () => {
    expect(BG_LATIN_MAPPINGS).toContain('щ => sht');
    expect(BG_LATIN_MAPPINGS).toContain('Щ => Sht');
    expect(BG_LATIN_MAPPINGS).toContain('ъ => a');
    expect(BG_LATIN_MAPPINGS).toHaveLength(60);
  });

  it('eş anlamlılar yalnızca arama analizöründe ve imajda varsa', () => {
    const withSynonyms = indexSettings({ replicas: 1, synonyms: true });
    expect(withSynonyms.number_of_replicas).toBe(1);
    expect(withSynonyms.analysis?.analyzer?.fold_search).toMatchObject({
      filter: ['any_latin', 'icu_folding', 'synonyms'],
    });
    expect(withSynonyms.analysis?.analyzer?.fold).toMatchObject({
      filter: ['any_latin', 'icu_folding'],
    });
    const plain = indexSettings({ replicas: 0, synonyms: false });
    expect(plain.analysis?.filter).not.toHaveProperty('synonyms');
    expect(plain.analysis?.analyzer?.fold_search).toMatchObject({
      filter: ['any_latin', 'icu_folding'],
    });
  });
});
