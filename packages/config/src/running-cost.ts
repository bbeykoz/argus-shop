import { loanLimits, loanPlan, loanTerms } from './loan.js';
import type { LoanConfig, RunningCostConfig } from './schema.js';

/**
 * Aracın aylık gerçek maliyeti (ADR-0147): yakıt, vergi, sigorta, kasko, bakım, yıllık işlemler ve
 * istenirse kredi taksiti. Tutarlar market ayarındaki örneklerdir; yakıt ve kilometre kullanıcının.
 */
export type RunningCostFuel = keyof RunningCostConfig['fuels'];

export const RUNNING_COST_ROWS = [
  'fuel',
  'tax',
  'insurance',
  'casco',
  'maintenance',
  'inspection',
  'vignette',
  'loan',
] as const;
export type RunningCostRow = (typeof RUNNING_COST_ROWS)[number];

/** İlandan okunan bilgiler; yakıtı bilinmeyen ya da ayarı kapalı araçta null. */
export interface RunningCostCar {
  readonly fuel: RunningCostFuel;
  readonly priceMinor: number;
  readonly age: number;
  readonly engineCc: number | null;
  readonly powerKw: number | null;
}

const KW_PER_HP = 0.7355;

export function runningCostCar(
  config: RunningCostConfig,
  listing: {
    readonly categoryKeys: readonly string[];
    readonly priceMinor: number;
    readonly year: number;
    /** Değerler katalog anahtarlarıyla: `fuel`, `year`, `engineCc`, `powerHp`. */
    readonly attributes: Readonly<Record<string, unknown>>;
  },
): RunningCostCar | null {
  const { fuel, year, engineCc, powerHp } = listing.attributes;
  if (
    !config.enabled ||
    listing.priceMinor <= 0 ||
    !listing.categoryKeys.some((key) => config.categories.includes(key)) ||
    typeof fuel !== 'string' ||
    !(fuel in config.fuels) ||
    typeof year !== 'number'
  ) {
    return null;
  }
  return {
    fuel: fuel as RunningCostFuel,
    priceMinor: listing.priceMinor,
    age: Math.max(0, listing.year - year),
    engineCc: typeof engineCc === 'number' && engineCc > 0 ? engineCc : null,
    powerKw: typeof powerHp === 'number' && powerHp > 0 ? powerHp * KW_PER_HP : null,
  };
}

/** 100 km tüketimi (onda bir birim): büyük motor daha çok yakar. */
export function typicalUse(config: RunningCostConfig, car: RunningCostCar): number {
  const base = config.fuels[car.fuel].per100Tenths;
  if (car.fuel === 'electric' || car.engineCc === null) return base;
  const factor = 0.7 + (0.3 * car.engineCc) / config.typicalCc;
  return Math.round(base * Math.min(2, Math.max(0.8, factor)));
}

const upTo = <T extends { readonly upTo: number | null }>(rows: readonly T[], value: number): T =>
  rows.find((row) => row.upTo === null || value <= row.upTo) ?? rows[rows.length - 1]!;

function yearlyTax({ tax, fuels, typicalCc }: RunningCostConfig, car: RunningCostCar): number {
  const size =
    tax.basis === 'ENGINE_CC'
      ? (car.engineCc ?? typicalCc)
      : (car.powerKw ?? (car.engineCc ?? typicalCc) * 0.055);
  const amount = upTo(tax.tiers, size).yearlyMinor * (tax.perUnit ? size : 1);
  return (
    (((amount * upTo(tax.ages, car.age).factorBps) / 10_000) * fuels[car.fuel].taxShareBps) / 10_000
  );
}

/** Ortalama kredi: seçilebilen en yüksek tutar ve ortadaki vade; kredi verilmeyen fiyatta null. */
function monthlyLoan(loan: LoanConfig, priceMinor: number): number | null {
  const limits = loan.enabled ? loanLimits(loan.vehicle, priceMinor) : null;
  const terms = limits ? loanTerms(loan.vehicle, limits.maxMonths) : [];
  const months = terms[Math.floor((terms.length - 1) / 2)];
  if (!limits || !months) return null;
  return loanPlan({
    principalMinor: limits.maxMinor,
    rateBps: loan.vehicle.rateBps,
    rateUnit: loan.rateUnit,
    taxBps: loan.vehicle.taxBps,
    months,
  }).monthlyMinor;
}

export interface RunningCostInput {
  readonly car: RunningCostCar;
  readonly yearlyKm: number;
  /** 100 km tüketimi (onda bir litre ya da kWh) ve birim fiyatı. */
  readonly per100Tenths: number;
  readonly unitMinor: number;
  readonly casco: boolean;
  readonly loan: boolean;
}

export interface RunningCost {
  /** Aylık tutarlar; sıfır olan kalem yazılmaz. */
  readonly rows: readonly { readonly key: RunningCostRow; readonly monthlyMinor: number }[];
  readonly monthlyMinor: number;
  /** Kilometre başına (kredi hariç). */
  readonly perKmMinor: number;
}

export function runningCost(
  config: RunningCostConfig,
  loan: LoanConfig,
  { car, yearlyKm, per100Tenths, unitMinor, casco, loan: withLoan }: RunningCostInput,
): RunningCost {
  const yearly: Record<Exclude<RunningCostRow, 'loan'>, number> = {
    fuel: (yearlyKm / 100) * (per100Tenths / 10) * unitMinor,
    tax: yearlyTax(config, car),
    insurance: config.insuranceMinor,
    casco: casco ? (car.priceMinor * config.cascoBps) / 10_000 : 0,
    maintenance:
      config.maintenance.yearlyMinor * (1 + (car.age * config.maintenance.agePercent) / 100),
    inspection: config.inspectionMinor,
    vignette: config.vignetteMinor,
  };
  const monthlyOf = (key: RunningCostRow) =>
    key === 'loan'
      ? withLoan
        ? (monthlyLoan(loan, car.priceMinor) ?? 0)
        : 0
      : Math.round(yearly[key] / 12);
  const rows = RUNNING_COST_ROWS.map((key) => ({ key, monthlyMinor: monthlyOf(key) })).filter(
    (row) => row.monthlyMinor > 0,
  );
  const sum = (items: typeof rows) => items.reduce((total, row) => total + row.monthlyMinor, 0);
  return {
    rows,
    monthlyMinor: sum(rows),
    perKmMinor:
      yearlyKm > 0
        ? Math.round((sum(rows.filter(({ key }) => key !== 'loan')) * 12) / yearlyKm)
        : 0,
  };
}

/** Bu fiyatta taşıt kredisi verilebiliyor mu (düğme yalnızca o zaman görünür). */
export const hasRunningLoan = (loan: LoanConfig, priceMinor: number): boolean =>
  monthlyLoan(loan, priceMinor) !== null;
