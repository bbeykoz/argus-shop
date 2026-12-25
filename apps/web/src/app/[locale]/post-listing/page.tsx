import { withoutStoreOnly } from '@argus/config';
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
import { blocked } from '../../../server/standing';
import { canListInStoreCategories } from '../../../server/stores';
import { StandingNote } from '../../../components/standing';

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
  // Kısıtlı, askıdaki veya kapatılan hesap yeni ilan yayınlayamaz (Faz 7h): sihirbaz açılmaz.
  if (await blocked('publish')) {
    const tStanding = await getTranslations('web.standing');
    return (
      <div className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-8">
        <h1 className="text-2xl font-bold">{tStanding('postListingTitle')}</h1>
        <Card>
          <StandingNote testId="post-listing-closed" />
        </Card>
      </div>
    );
  }
  const { category } = await searchParams;
  const { locale } = await pageContext();
  const t = await getTranslations('web.wizard.category');
  const all = await loadCategoryTree();
  // Kozmetik, süpermarket ve iç giyim yalnızca mağazalara (giydirme d4); kuralı API uygular.
  const tree = (await canListInStoreCategories()) ? all : withoutStoreOnly(all);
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
