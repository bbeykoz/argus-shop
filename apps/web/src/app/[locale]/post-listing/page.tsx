import { buttonVariants, Card } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { CategoryStep } from '../../../components/listing/category-step';
import { DetailsStep } from '../../../components/listing/details-step';
import { WizardFrame } from '../../../components/listing/wizard-frame';
import { Link } from '../../../i18n/navigation';
import { categoryTrail } from '../../../lib/category-search';
import { wizardSteps } from '../../../lib/listing-wizard';
import { loadCategorySchema, loadCategoryTree } from '../../../server/listings';
import { pageContext } from '../../../server/context';
import { requireUser } from '../../../server/require-user';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.wizard');
  return { title: t('title'), robots: { index: false } };
}

/**
 * Yeni ilan: kategori seçilir (adrese `?category=` yazılır), bilgiler adımı taslağı açar.
 * Sonraki adımlar taslağın kendi adresinde (`/post-listing/[id]`) sürer.
 */
export default async function NewListingPage({
  searchParams,
}: PageProps<'/[locale]/post-listing'>) {
  await requireUser('/post-listing');
  const { category } = await searchParams;
  const { locale } = await pageContext();
  const t = await getTranslations('web.wizard.category');
  const tree = await loadCategoryTree();
  const trail = typeof category === 'string' ? categoryTrail(tree, category) : [];
  const leaf = trail.at(-1);
  const schema = leaf && leaf.children.length === 0 ? await loadCategorySchema(leaf.id) : null;

  if (!schema) {
    return (
      <WizardFrame
        listingId={null}
        steps={wizardSteps('PHYSICAL')}
        current="category"
        status={null}
      >
        <CategoryStep tree={tree} context={null} currentId={null} />
      </WizardFrame>
    );
  }
  return (
    <WizardFrame
      listingId={null}
      steps={wizardSteps(schema.listingType)}
      current="details"
      status={null}
    >
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm" data-testid="chosen-category">
          {t('chosen', { path: trail.map((node) => node.name).join(' › ') })}
        </p>
        <Link href="/post-listing" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
          {t('change')}
        </Link>
      </Card>
      <DetailsStep schema={schema} listing={null} context={null} locale={locale} />
    </WizardFrame>
  );
}
