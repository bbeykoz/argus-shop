import { buttonVariants, Card } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { RequestForm } from '../../../../components/buy-requests/request-form';
import { CategoryStep } from '../../../../components/listing/category-step';
import { StandingNote } from '../../../../components/standing';
import { Link } from '../../../../i18n/navigation';
import { pageContext } from '../../../../server/context';
import { loadCategoryTree, loadPlaces } from '../../../../server/listings';
import { requireUser } from '../../../../server/require-user';
import { categoryTrailById } from '../../../../server/search';
import { blocked } from '../../../../server/standing';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.buyRequests.form');
  return { title: t('title'), robots: { index: false } };
}

/** Alım ilanı yazma: önce kategori (adrese yazılır), sonra form ve önizleme. */
export default async function NewWantedPage({ searchParams }: PageProps<'/[locale]/wanted/new'>) {
  const { locale, config } = await pageContext();
  if (!config.buyRequests.enabled) notFound();
  await requireUser('/wanted/new');
  const [t, { category }, closed] = await Promise.all([
    getTranslations('web.buyRequests.form'),
    searchParams,
    blocked('publish'),
  ]);
  const trail = typeof category === 'string' ? await categoryTrailById(category) : [];
  const leaf = trail.at(-1);
  const chosen = leaf !== undefined && leaf.children.length === 0;
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-extrabold tracking-tight" data-testid="wanted-new-title">
          {t('title')}
        </h1>
        <p className="text-muted-foreground">{t('lead')}</p>
      </div>
      {closed ? (
        <Card>
          <StandingNote testId="wanted-closed" />
        </Card>
      ) : chosen ? (
        <>
          <Card className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm" data-testid="chosen-category">
              {t('category', { path: trail.map((node) => node.name).join(' › ') })}
            </p>
            <Link href="/wanted/new" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
              {t('change')}
            </Link>
          </Card>
          <RequestForm
            category={trail.map(({ id, key, name, slug }) => ({ id, key, name, slug }))}
            currency={config.currency}
            places={(await loadPlaces()).map(({ id, name }) => ({ id, name }))}
            limits={config.buyRequests}
            locale={locale}
          />
        </>
      ) : (
        <section aria-labelledby="wanted-category" className="flex flex-col gap-3">
          <h2 id="wanted-category" className="text-xl font-bold">
            {t('categoryTitle')}
          </h2>
          <CategoryStep
            tree={await loadCategoryTree()}
            context={null}
            currentId={null}
            target="/wanted/new"
          />
        </section>
      )}
    </div>
  );
}
