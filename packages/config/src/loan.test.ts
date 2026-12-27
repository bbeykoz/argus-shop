import { MARKETS } from '@argus/types';
import { describe, expect, it } from 'vitest';
import { loanKind, loanLimits, loanPlan, loanTerms } from './loan.js';
import { marketDefaults } from './markets.js';
import { loanSchema } from './schema.js';

const TR = marketDefaults('TR').loan;
const BG = marketDefaults('BG').loan;

describe('kredi hesaplama', () => {
  it('eşit taksit: aylık %2, 12 ay, vergisiz', () => {
    const plan = loanPlan({
      principalMinor: 10_000_000,
      rateBps: 200,
      rateUnit: 'MONTHLY',
      taxBps: 0,
      months: 12,
    });
    // 100.000 × 0,02 / (1 − 1,02^−12) = 9.455,96
    expect(plan).toEqual({ monthlyMinor: 945_596, totalMinor: 11_347_152, costMinor: 1_347_152 });
  });

  it('yıllık oran on ikiye bölünür, vergi oranı büyütür, faizsizde anapara bölünür', () => {
    const base = { principalMinor: 12_000_000, months: 12 } as const;
    const yearly = loanPlan({ ...base, rateBps: 2_400, rateUnit: 'YEARLY', taxBps: 0 });
    const monthly = loanPlan({ ...base, rateBps: 200, rateUnit: 'MONTHLY', taxBps: 0 });
    expect(yearly).toEqual(monthly);
    const taxed = loanPlan({ ...base, rateBps: 200, rateUnit: 'MONTHLY', taxBps: 3_000 });
    expect(taxed).toEqual(loanPlan({ ...base, rateBps: 260, rateUnit: 'MONTHLY', taxBps: 0 }));
    expect(loanPlan({ ...base, rateBps: 0, rateUnit: 'MONTHLY', taxBps: 0 })).toEqual({
      monthlyMinor: 1_000_000,
      totalMinor: 12_000_000,
      costMinor: 0,
    });
  });

  it('kredi türü kategoriden; kiralıkta ve kapalıyken yok', () => {
    expect(loanKind(TR, ['vehicles', 'vehicles.cars'])).toBe('vehicle');
    expect(loanKind(TR, ['realEstate', 'realEstate.housing', 'realEstate.housing.sale'])).toBe(
      'property',
    );
    expect(loanKind(TR, ['realEstate', 'realEstate.housing', 'realEstate.housing.rent'])).toBe(
      null,
    );
    expect(loanKind({ ...TR, enabled: false }, ['vehicles', 'vehicles.cars'])).toBeNull();
  });

  it('fiyat kademesi: pay ve vade; kredi verilmeyen fiyatta null', () => {
    expect(loanLimits(TR.vehicle, 100_000_000)).toEqual({ maxMinor: 70_000_000, maxMonths: 48 });
    expect(loanLimits(TR.vehicle, 900_000_000)).toBeNull();
    expect(loanLimits(TR.vehicle, 0)).toBeNull();
    expect(loanLimits(BG.property, 20_000_000)).toEqual({ maxMinor: 17_000_000, maxMonths: 360 });
    expect(loanTerms(TR.vehicle, 24)).toEqual([12, 24]);
  });

  it('kademeler artar ve sonuncusu açıktır', () => {
    for (const market of MARKETS) {
      const { loan } = marketDefaults(market);
      expect(loanSchema.safeParse(loan).success).toBe(true);
      const reversed = { ...loan.vehicle, tiers: [...loan.vehicle.tiers, loan.vehicle.tiers[0]] };
      expect(loanSchema.safeParse({ ...loan, vehicle: reversed }).success).toBe(false);
    }
  });
});
