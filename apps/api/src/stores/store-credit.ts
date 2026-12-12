import type { StoresConfig } from '@argus/config';
import { HttpStatus } from '@nestjs/common';
import { AppException } from '../common/app.exception.js';
import { Prisma } from '../generated/prisma/client.js';
import { addMonths, findPlan, isActive } from './store-plan.js';

type Tx = Prisma.TransactionClient;

/** Aboneliğin, şu anı içeren kredi ayı: başlangıçtan itibaren takvim ayları. */
export function creditCycle(startsAt: Date, now: Date): { start: Date; end: Date } {
  let k =
    (now.getUTCFullYear() - startsAt.getUTCFullYear()) * 12 +
    (now.getUTCMonth() - startsAt.getUTCMonth());
  if (k < 0) k = 0;
  while (k > 0 && addMonths(startsAt, k) > now) k -= 1;
  while (addMonths(startsAt, k + 1) <= now) k += 1;
  return { start: addMonths(startsAt, k), end: addMonths(startsAt, k + 1) };
}

/** Bir planın bu ayki kredisi. `end`, ay sonu veya abonelik bitişinden önce geleni. */
export interface CreditSource {
  readonly plan: string;
  readonly start: Date;
  readonly end: Date;
  readonly amountMinor: bigint;
}

/**
 * İlanın kök kategorisinde harcanabilecek krediler: etkin, kategoriyi kapsayan ve kredisi olan
 * planlar. Önce biten önce harcanır.
 */
export function creditSources(
  config: StoresConfig,
  subscriptions: readonly {
    readonly plan: string;
    readonly startsAt: Date;
    readonly endsAt: Date;
    readonly cancelledAt: Date | null;
  }[],
  root: string,
  now: Date,
): CreditSource[] {
  return subscriptions
    .flatMap((subscription) => {
      if (!isActive(subscription, now)) return [];
      const plan = findPlan(config, subscription.plan);
      if (!plan || plan.monthlyCreditMinor <= 0 || !plan.categories.includes(root)) return [];
      const cycle = creditCycle(subscription.startsAt, now);
      return [
        {
          plan: plan.code,
          start: cycle.start,
          end: cycle.end < subscription.endsAt ? cycle.end : subscription.endsAt,
          amountMinor: BigInt(plan.monthlyCreditMinor),
        },
      ];
    })
    .sort((a, b) => a.end.getTime() - b.end.getTime());
}

/** Kaynakların kalan kredisi (harcanmamış ay tam kredidir). */
export async function remainingCredits(
  db: Tx,
  userId: string,
  sources: readonly CreditSource[],
): Promise<{ source: CreditSource; remaining: bigint }[]> {
  if (sources.length === 0) return [];
  const grants = await db.storeCreditGrant.findMany({
    where: {
      userId,
      OR: sources.map((s) => ({ plan: s.plan, cycleStart: s.start })),
    },
    select: { plan: true, cycleStart: true, usedMinor: true },
  });
  return sources.map((source) => {
    const grant = grants.find(
      (g) => g.plan === source.plan && g.cycleStart.getTime() === source.start.getTime(),
    );
    const remaining = source.amountMinor - (grant?.usedMinor ?? 0n);
    return { source, remaining: remaining > 0n ? remaining : 0n };
  });
}

export const creditInsufficient = () =>
  new AppException('listing.errors.creditInsufficient', HttpStatus.CONFLICT);

/**
 * Krediden harcar (çağıranın işleminde): alımın tamamını karşılayan ilk kaynak. Ay satırı yoksa
 * açılır, sonra kilitlenir; eş zamanlı iki alım aynı krediyi iki kez harcayamaz. Harcanan kredi
 * satırının kimliğini döner.
 */
export async function spendCredit(
  tx: Tx,
  userId: string,
  currency: string,
  sources: readonly CreditSource[],
  amountMinor: bigint,
): Promise<string> {
  for (const source of sources) {
    if (source.amountMinor < amountMinor) continue;
    const key = { userId_plan_cycleStart: { userId, plan: source.plan, cycleStart: source.start } };
    const row = await tx.storeCreditGrant.upsert({
      where: key,
      create: {
        userId,
        plan: source.plan,
        cycleStart: source.start,
        cycleEnd: source.end,
        amountMinor: source.amountMinor,
        currency,
      },
      update: {},
    });
    await tx.$queryRaw(Prisma.sql`
      SELECT "id" FROM "StoreCreditGrant" WHERE "id" = ${row.id}::uuid FOR UPDATE`);
    const grant = await tx.storeCreditGrant.findUniqueOrThrow({ where: { id: row.id } });
    if (grant.amountMinor - grant.usedMinor < amountMinor) continue;
    await tx.storeCreditGrant.update({
      where: { id: grant.id },
      data: { usedMinor: grant.usedMinor + amountMinor },
    });
    return grant.id;
  }
  throw creditInsufficient();
}
