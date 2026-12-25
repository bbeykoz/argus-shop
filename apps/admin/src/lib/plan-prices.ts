import type { StorePlan } from '@argus/config';
import { planPath } from './settings';

/** Mağaza paketleri tablosu (giydirme d5): fiyat, satış durumu ve haklar. Saf fonksiyonlar. */

type Period = StorePlan['periods'][number];

/** Bölüm değerindeki paketler; beklenen biçimde değilse `null` (tablo yerine JSON düzenlenir). */
export function asPlans(value: unknown): readonly StorePlan[] | null {
  const valid =
    Array.isArray(value) &&
    value.every(
      (plan: Partial<StorePlan> | null) =>
        typeof plan?.code === 'string' && Array.isArray(plan.periods),
    );
  return valid ? (value as readonly StorePlan[]) : null;
}

export const withPlan = (
  plans: readonly StorePlan[],
  code: string,
  patch: Partial<StorePlan>,
): StorePlan[] => plans.map((plan) => (plan.code === code ? { ...plan, ...patch } : plan));

export const withPrice = (
  plans: readonly StorePlan[],
  code: string,
  months: number,
  priceMinor: number,
): StorePlan[] =>
  plans.map((plan) =>
    plan.code === code
      ? {
          ...plan,
          periods: plan.periods.map((p) =>
            p.months === months ? { ...p, priceMinor } : p,
          ) as StorePlan['periods'],
        }
      : plan,
  );

/** Dönemin aylık karşılığı (alt birim, yuvarlanmış). */
export const perMonth = (period: Period): number => Math.round(period.priceMinor / period.months);

/** Aylık pakete göre kazanç (%); aylık dönemin kendisinde veya aylık dönem yoksa `null`. */
export function savingPercent(plan: StorePlan, period: Period): number | null {
  const monthly = plan.periods.find((p) => p.months === 1);
  if (!monthly || period.months === 1) return null;
  return Math.round((1 - period.priceMinor / (monthly.priceMinor * period.months)) * 100);
}

type Translate = ((key: string, values?: Record<string, number | string>) => string) & {
  has(key: string): boolean;
};

/** Değişiklik listesinde paket alanının adı: "Perakende · 3 aylık fiyat"; paket yolu değilse null. */
export function planLabel(path: string, t: Translate, tPlans: Translate): string | null {
  const plan = planPath(path);
  if (!plan) return null;
  const name = tPlans.has(`${plan.code}.name`) ? tPlans(`${plan.code}.name`) : plan.code;
  const field =
    plan.months !== null
      ? t('priceOf', { months: plan.months })
      : t.has(`change.${plan.field}`)
        ? t(`change.${plan.field}`)
        : plan.field;
  return `${name} · ${field}`;
}
