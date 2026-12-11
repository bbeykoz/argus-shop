import { describe, expect, it } from 'vitest';
import { listingIdFromInput, nameRequired } from './dsa';

const ID = '0193a5b2-7c1e-7f00-8a00-000000000001';

describe('listingIdFromInput', () => {
  it('ilan adresinden kimliği okur (TR ve BG yolları, sorgu ve parça)', () => {
    expect(listingIdFromInput(`https://argus.com.tr/tr/ilan/kirmizi-elbise-${ID}`)).toBe(ID);
    expect(listingIdFromInput(`https://argus.bg/bg/obyava/rokla-${ID}?x=1#foto`)).toBe(ID);
    expect(listingIdFromInput(`  /tr/ilan/elbise-${ID}/  `)).toBe(ID);
  });

  it('yalnızca kimlik de kabul edilir; büyük harf küçültülür', () => {
    expect(listingIdFromInput(ID.toUpperCase())).toBe(ID);
  });

  it('ilan adresi olmayan girdide undefined', () => {
    expect(listingIdFromInput('')).toBeUndefined();
    expect(listingIdFromInput('https://argus.com.tr/tr/arama?q=elbise')).toBeUndefined();
    expect(listingIdFromInput('merhaba')).toBeUndefined();
  });
});

describe('nameRequired', () => {
  it('çocuk güvenliği dışında ad zorunlu', () => {
    expect(nameRequired('CHILD_SAFETY')).toBe(false);
    expect(nameRequired('SCAM')).toBe(true);
  });
});
