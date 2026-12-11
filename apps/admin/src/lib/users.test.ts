import { describe, expect, it } from 'vitest';
import {
  AUDIT_QUERY_KEYS,
  businessView,
  formatMetadata,
  isUserId,
  pageOf,
  parseRejectNote,
  parseRolesForm,
  queryString,
  USER_QUERY_KEYS,
} from './users';

const form = (entries: [string, string][]) => {
  const data = new FormData();
  for (const [key, value] of entries) data.append(key, value);
  return data;
};

describe('kullanıcı yönetimi yardımcıları', () => {
  it('kimlik, görünüm ve sayfa', () => {
    expect(isUserId('0193a5b2-7c1e-7f00-8a00-000000000001')).toBe(true);
    expect(isUserId('tr_0193a5b2-7c1e-7f00-8a00-000000000001')).toBe(false);
    expect(businessView('APPROVED')).toBe('APPROVED');
    expect(businessView('DRAFT')).toBe('PENDING');
    expect(pageOf('3')).toBe(3);
    expect(pageOf('-1')).toBe(0);
    expect(pageOf('1.5')).toBe(0);
    expect(pageOf(undefined)).toBe(0);
  });

  it('adres sorgusu yalnızca bilinen ve dolu anahtarlar', () => {
    expect(queryString({ q: ' ali ', status: '', other: 'x', page: '0' }, USER_QUERY_KEYS)).toBe(
      '?q=ali',
    );
    expect(queryString({ action: 'kyc', page: '2', to: ['a', 'b'] }, AUDIT_QUERY_KEYS)).toBe(
      '?action=kyc&page=2',
    );
    expect(queryString({}, USER_QUERY_KEYS)).toBe('');
  });

  it('rol formu: bilinen roller sırayla, rol yoksa market boş', () => {
    expect(
      parseRolesForm(
        form([
          ['roles', 'FINANCE'],
          ['roles', 'MODERATOR'],
          ['roles', 'ROOT'],
          ['markets', 'TR'],
          ['markets', 'XX'],
        ]),
      ),
    ).toEqual({ ok: true, roles: ['MODERATOR', 'FINANCE'], markets: ['TR'] });
    expect(parseRolesForm(form([['markets', 'BG']]))).toEqual({
      ok: true,
      roles: [],
      markets: [],
    });
    expect(parseRolesForm(form([['roles', 'RISK']]))).toEqual({
      ok: false,
      code: 'marketsRequired',
    });
  });

  it('ret gerekçesi 10–500 karakter', () => {
    expect(parseRejectNote(form([['note', ' kısa ']]))).toEqual({ ok: false, code: 'too_small' });
    expect(parseRejectNote(form([['note', 'x'.repeat(501)]]))).toEqual({
      ok: false,
      code: 'too_big',
    });
    expect(parseRejectNote(form([['note', ' Belge okunmuyor. ']]))).toEqual({
      ok: true,
      note: 'Belge okunmuyor.',
    });
  });

  it('ek veri biçimi', () => {
    expect(formatMetadata(null)).toBeNull();
    expect(formatMetadata({})).toBeNull();
    expect(formatMetadata({ roles: ['RISK'] })).toBe('{\n  "roles": [\n    "RISK"\n  ]\n}');
  });
});
