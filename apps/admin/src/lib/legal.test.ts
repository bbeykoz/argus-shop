import { describe, expect, it } from 'vitest';
import { legalFieldName, legalPublishBody } from './legal';

const form = (entries: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.set(key, value);
  return data;
};

describe('legalPublishBody', () => {
  it('varsayılan dil her zaman; diğer diller işaretliyse; boş özet gönderilmez', () => {
    const body = legalPublishBody(
      form({
        'title.tr': ' Sözleşme ',
        'body.tr': 'Metin',
        'changeSummary.tr': '',
        'include.en': 'on',
        'title.en': 'Terms',
        'body.en': 'Text',
        'changeSummary.en': 'Fees',
        'title.bg': 'Условия',
        requiresReconsent: 'on',
      }),
      'TERMS',
      ['tr', 'en', 'bg'],
      'tr',
      true,
    );
    expect(body).toEqual({
      type: 'TERMS',
      requiresReconsent: true,
      texts: [
        { locale: 'tr', title: 'Sözleşme', body: 'Metin' },
        { locale: 'en', title: 'Terms', body: 'Text', changeSummary: 'Fees' },
      ],
    });
  });

  it('yeniden onay izinli değilse gönderilmez', () => {
    const body = legalPublishBody(
      form({ requiresReconsent: 'on' }),
      'COOKIE_POLICY',
      ['bg'],
      'bg',
      false,
    );
    expect(body.requiresReconsent).toBe(false);
  });
});

describe('legalFieldName', () => {
  it('metin dizinini dile çevirir; diğer alanlar aynen', () => {
    const body = legalPublishBody(form({ 'include.en': 'on' }), 'TERMS', ['tr', 'en'], 'tr', true);
    expect(legalFieldName('texts.1.body', body)).toBe('body.en');
    expect(legalFieldName('texts.0.title', body)).toBe('title.tr');
    expect(legalFieldName('texts.5.title', body)).toBe('texts.5.title');
    expect(legalFieldName('requiresReconsent', body)).toBe('requiresReconsent');
  });
});
