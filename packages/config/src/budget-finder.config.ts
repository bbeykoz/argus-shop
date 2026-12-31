import type { Market } from '@argus/types';

/**
 * "Bütçene göre bul" (göze çarpanlar 6, ADR-0135): Vasıta & Emlak sayfasında tutar kaydırılır, o
 * paraya kaç araç ve ev olduğu görünür. Satın alma ve aylık kira ayrı ölçektedir.
 */
export const BUDGET_MODES = ['buy', 'rent'] as const;
export type BudgetMode = (typeof BUDGET_MODES)[number];

/** Ölçeğin kategorileri, gösterim sırasıyla; markette kapalı olan gösterilmez. */
export const BUDGET_CATEGORIES: Readonly<Record<BudgetMode, readonly string[]>> = {
  buy: ['vehicles.cars', 'realEstate.housing.sale'],
  rent: ['realEstate.housing.rent'],
};

export interface BudgetScale {
  /** Kaydırıcının durakları, para biriminin tam biriminde (₺, €), artan sırada. */
  readonly steps: readonly number[];
  /** Açılıştaki durağın sırası. */
  readonly start: number;
}

export const BUDGET_SCALES: Readonly<Record<Market, Readonly<Record<BudgetMode, BudgetScale>>>> = {
  TR: {
    buy: {
      steps: [
        250_000, 500_000, 750_000, 1_000_000, 1_500_000, 2_000_000, 3_000_000, 4_000_000, 5_000_000,
        7_500_000, 10_000_000, 15_000_000, 25_000_000,
      ],
      start: 5,
    },
    rent: {
      steps: [
        10_000, 15_000, 20_000, 25_000, 30_000, 35_000, 40_000, 50_000, 60_000, 75_000, 100_000,
        150_000,
      ],
      start: 4,
    },
  },
  BG: {
    buy: {
      steps: [
        2_500, 5_000, 7_500, 10_000, 15_000, 20_000, 30_000, 50_000, 75_000, 100_000, 150_000,
        200_000, 300_000,
      ],
      start: 7,
    },
    rent: {
      steps: [200, 300, 400, 500, 600, 700, 800, 1_000, 1_250, 1_500, 2_000, 3_000],
      start: 4,
    },
  },
};
