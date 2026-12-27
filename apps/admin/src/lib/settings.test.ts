import { SETTING_SECTIONS, sectionJsonSchema } from '@argus/config';
import { getMessages } from '@argus/i18n';
import { LOCALES } from '@argus/types';
import { describe, expect, it } from 'vitest';
import {
  changes,
  containsLocked,
  displayValue,
  fieldOfIssue,
  fieldPaths,
  fieldTree,
  isLocked,
  jsonText,
  labelKey,
  labelPath,
  planPath,
  unitOf,
  valueAt,
  withValue,
  type JsonSchema,
} from './settings';

const schemaOf = (section: (typeof SETTING_SECTIONS)[number]) =>
  sectionJsonSchema(section) as JsonSchema;

describe('ayar formu: şemadan alanlar', () => {
  it('nesneyi gruplar; sayı, açma/kapama, seçenek, metin ve JSON alanlarını ayırır', () => {
    const tree = fieldTree(schemaOf('listing'), 'listing');
    expect(tree.kind).toBe('group');
    const kinds = new Map<string, string>();
    const walk = (node: ReturnType<typeof fieldTree>) => {
      kinds.set(node.path, node.kind);
      if (node.kind === 'group') node.children.forEach(walk);
    };
    walk(tree);
    expect(kinds.get('listing.durationDays')).toBe('number');
    expect(kinds.get('listing.photos')).toBe('group');
    expect(kinds.get('listing.photos.minByType')).toBe('json');
    expect(kinds.get('listing.reviewMode')).toBe('enum');
    expect(fieldTree(schemaOf('payments'), 'payments')).toMatchObject({ kind: 'group' });
    expect(fieldTree({ type: 'boolean' }, 'x')).toEqual({ kind: 'boolean', path: 'x' });
    expect(fieldTree({ type: 'string' }, 'x')).toEqual({ kind: 'text', path: 'x' });
    expect(fieldTree({ type: 'integer', minimum: 1, maximum: 9 }, 'x')).toEqual({
      kind: 'number',
      path: 'x',
      integer: true,
      min: 1,
      max: 9,
    });
    expect(fieldTree({ type: 'number', maximum: 2 ** 60 }, 'x')).toEqual({
      kind: 'number',
      path: 'x',
      integer: false,
    });
    const stores = fieldTree(schemaOf('stores'), 'stores');
    expect(
      stores.kind === 'group' && stores.children.find((n) => n.path === 'stores.plans'),
    ).toEqual({ kind: 'plans', path: 'stores.plans' });
    const hero = fieldTree(sectionJsonSchema('homeHero') as JsonSchema, 'homeHero');
    expect(
      hero.kind === 'group' && hero.children.find((n) => n.path === 'homeHero.slides'),
    ).toEqual({ kind: 'slides', path: 'homeHero.slides' });
    expect(fieldTree({ type: 'integer' }, 'newMemberDays')).toMatchObject({ kind: 'number' });
  });

  it('her alanın üç dilde adı var', () => {
    for (const locale of LOCALES) {
      const { settings } = getMessages(locale);
      for (const section of SETTING_SECTIONS) {
        expect(settings.sections[section], `${locale} ${section}`).toBeTruthy();
        for (const path of fieldPaths(fieldTree(schemaOf(section), section)).slice(1)) {
          const fields = settings.fields as Record<string, string>;
          expect(fields[labelKey(path)], `${locale} ${path}`).toBeTruthy();
        }
      }
    }
  });
});

describe('ayar formu: değerler', () => {
  it('kilitli yol ve altındaki alanlar', () => {
    const locked = ['payments.fees', 'shipping.carriers'];
    expect(isLocked('payments.fees.sellerCommissionBps', locked)).toBe(true);
    expect(isLocked('payments.fees', locked)).toBe(true);
    expect(isLocked('payments.feesX', locked)).toBe(false);
    expect(containsLocked('payments', locked)).toBe(true);
    expect(containsLocked('listing', locked)).toBe(false);
  });

  it('yol okur ve değişmez kopya yazar', () => {
    const value = { a: 1, photos: { max: 5, min: 1 } };
    expect(valueAt(value, 'listing.photos.max', 'listing')).toBe(5);
    expect(valueAt(7, 'newMemberDays', 'newMemberDays')).toBe(7);
    expect(valueAt(value, 'listing.x.y', 'listing')).toBeUndefined();
    const next = withValue(value, 'listing.photos.max', 'listing', 9) as typeof value;
    expect(next).toEqual({ a: 1, photos: { max: 9, min: 1 } });
    expect(value.photos.max).toBe(5);
    expect(withValue(7, 'newMemberDays', 'newMemberDays', 8)).toBe(8);
    expect(withValue(null, 'x.a.b', 'x', 1)).toEqual({ a: { b: 1 } });
  });

  it('yaprak farkları; geçmişte eksik alan dosya değeri', () => {
    expect(
      changes({ a: 1, b: { c: [1] }, d: 'x' }, { a: 2, b: { c: [1, 2] }, d: 'x' }, 's'),
    ).toEqual([
      { path: 's.a', before: 1, after: 2 },
      { path: 's.b.c', before: [1], after: [1, 2] },
    ]);
    expect(changes(undefined, { a: 1 }, 's')).toEqual([
      { path: 's.a', before: undefined, after: 1 },
    ]);
    expect(changes({ a: 1 }, undefined, 's')).toEqual([
      { path: 's.a', before: 1, after: undefined },
    ]);
    expect(changes(10, undefined, 'n')).toEqual([{ path: 'n', before: 10, after: undefined }]);
    expect(changes({ a: 1 }, { a: 1 }, 's')).toEqual([]);
  });

  it('anahtarlı dizide fark öğe öğe: paket ve dönem yolda', () => {
    const plan = (price: number) => ({
      code: 'retail',
      seats: 3,
      periods: [
        { months: 1, priceMinor: price },
        { months: 3, priceMinor: 300 },
      ],
    });
    expect(changes({ plans: [plan(100)] }, { plans: [plan(120)] }, 'stores')).toEqual([
      { path: 'stores.plans.retail.periods.1.priceMinor', before: 100, after: 120 },
    ]);
    expect(
      changes(
        undefined,
        { plans: [{ code: 'retail', periods: [{ months: 1, priceMinor: 120 }] }] },
        'stores',
      ),
    ).toEqual([
      { path: 'stores.plans.retail.periods.1.priceMinor', before: undefined, after: 120 },
    ]);
    expect(planPath('stores.plans.retail.periods.1.priceMinor')).toEqual({
      code: 'retail',
      months: 1,
      field: 'priceMinor',
    });
    expect(planPath('stores.plans.retail.seats')).toEqual({
      code: 'retail',
      months: null,
      field: 'seats',
    });
    expect(planPath('stores.reminderDays')).toBeNull();
  });

  it('gösterim, birim, etiket yolu ve hata alanı', () => {
    expect(displayValue(3)).toBe('3');
    expect(displayValue('x')).toBe('x');
    expect(displayValue(true)).toBe('true');
    expect(displayValue({ a: 1 })).toBe('{"a":1}');
    expect(jsonText([1])).toBe('[\n  1\n]');
    expect(unitOf('payments.fees.sellerCommissionBps')).toBe('bps');
    expect(unitOf('listing.maxPriceMinor')).toBe('minor');
    expect(unitOf('listing.photos.maxBytes')).toBe('bytes');
    expect(unitOf('listing.durationDays')).toBeNull();
    expect(labelKey('listing.photos.max')).toBe('listing__photos__max');
    const known = new Set(['ads', 'ads.slots']);
    expect(labelPath('ads.slots.HOME_TOP', known)).toEqual({ path: 'ads.slots', rest: 'HOME_TOP' });
    expect(labelPath('ads.slots', known)).toEqual({ path: 'ads.slots', rest: '' });
    expect(fieldOfIssue('listing.durationDays', 'listing')).toBe('listing.durationDays');
    expect(fieldOfIssue('listing', 'listing')).toBe('listing');
    expect(fieldOfIssue('shipping', 'listing')).toBeNull();
  });
});
