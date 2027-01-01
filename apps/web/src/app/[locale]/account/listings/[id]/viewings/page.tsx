import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Section } from '../../../../../../components/page-shell';
import { ViewingPlanner } from '../../../../../../components/viewings/viewing-planner';
import { Link } from '../../../../../../i18n/navigation';
import { plannerDays } from '../../../../../../lib/viewings';
import { pageContext } from '../../../../../../server/context';
import { requireUser } from '../../../../../../server/require-user';
import { loadViewingPlan } from '../../../../../../server/viewings';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.viewings');
  return { title: t('planTitle'), robots: { index: false } };
}

/** Satıcının gezme saatleri (ADR-0149). */
export default async function ListingViewingsPage({
  params,
}: PageProps<'/[locale]/account/listings/[id]/viewings'>) {
  const { id } = await params;
  await requireUser({ pathname: '/account/listings/[id]/viewings', params: { id } });
  const plan = await loadViewingPlan(id);
  if (!plan) notFound();
  const t = await getTranslations('web.viewings');
  const { locale, config } = await pageContext();
  const { viewings, timeZone } = config;
  return (
    <Section title={t('planTitle')} description={plan.listing.title}>
      <div className="flex flex-wrap gap-4 text-sm">
        <Link href="/account/listings" className="text-primary hover:underline">
          ← {t('backToListings')}
        </Link>
        <Link href="/account/viewings" className="text-primary hover:underline">
          {t('mineTitle')}
        </Link>
      </div>
      <p className="text-sm text-muted-foreground">
        {t('planDescription', { minutes: viewings.slotMinutes })}
      </p>
      <ViewingPlanner
        listingId={plan.listing.id}
        days={plannerDays(viewings, plan.slots, timeZone, locale, new Date())}
        open={plan.slots.filter((slot) => !slot.booked).map((slot) => slot.startsAt)}
        note={plan.note ?? ''}
        noteMax={viewings.noteMax}
        maxSlots={viewings.maxSlots}
      />
    </Section>
  );
}
