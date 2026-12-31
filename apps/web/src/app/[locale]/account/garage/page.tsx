import { categoryLook } from '@argus/config';
import { formatMoney } from '@argus/i18n';
import { Alert, Card } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { GarageCard } from '../../../../components/garage/garage-card';
import { GarageForm } from '../../../../components/garage/garage-form';
import { GarageScene } from '../../../../components/garage/garage-scene';
import { Section } from '../../../../components/page-shell';
import { CategoryIcon } from '../../../../components/world/category-icon';
import { Link } from '../../../../i18n/navigation';
import {
  garageFields,
  garageTotal,
  type GarageCategory,
  type GarageItem,
} from '../../../../lib/garage';
import { pageContext } from '../../../../server/context';
import { loadGarage } from '../../../../server/garage';
import { loadCategorySchema, loadPlaces } from '../../../../server/listings';
import { requireUser } from '../../../../server/require-user';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.garage');
  return { title: t('title'), robots: { index: false } };
}

/**
 * Garajım ve Evim (ADR-0141): kullanıcının aracı ve evi, tahmini değeri ve son günleri. Yeni kayıt
 * `?add=<kategori>`, düzenleme `?edit=<kayıt>` ile aynı sayfada açılır.
 */
export default async function GaragePage({ searchParams }: PageProps<'/[locale]/account/garage'>) {
  await requireUser('/account/garage');
  const { config, locale } = await pageContext();
  if (!config.garage.enabled) notFound();
  const { add, edit } = await searchParams;
  const [t, garage] = await Promise.all([getTranslations('web.garage'), loadGarage()]);
  if (!garage) {
    return (
      <Section title={t('title')}>
        <Alert tone="danger">{t('failed')}</Alert>
      </Section>
    );
  }
  const categoryOf = new Map(garage.categories.map((category) => [category.id, category]));
  const editing = garage.items.find((item) => item.id === edit) ?? null;
  const category = categoryOf.get(editing?.categoryId ?? (typeof add === 'string' ? add : ''));
  if (category) return <Form category={category} item={editing} />;

  const total = garageTotal(garage.items, garage.currency);
  const full = garage.items.length >= garage.max;
  return (
    <>
      <Section title={t('title')} description={t('description')}>
        {garage.items.length > 1 && total ? (
          <p className="flex flex-col gap-1" data-testid="garage-total">
            <span className="text-sm font-semibold text-muted-foreground">{t('total')}</span>
            <strong className="text-3xl font-black tabular-nums tracking-tight sm:text-4xl">
              {formatMoney(total, locale, { trimZeros: true })}
            </strong>
          </p>
        ) : null}
        {garage.items.length === 0 ? (
          <div className="overflow-hidden rounded-2xl">
            <GarageScene shape="car" seed="argus" closed />
          </div>
        ) : null}
        {full ? (
          <p className="text-sm text-muted-foreground">{t('full', { max: garage.max })}</p>
        ) : (
          <div className="flex flex-col gap-3">
            <h3 className="text-base font-bold">
              {t(garage.items.length === 0 ? 'first' : 'add')}
            </h3>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3" data-testid="garage-add">
              {garage.categories.map(({ id, key, name, kind }) => {
                const look = categoryLook(key);
                return (
                  <li key={id} className="flex">
                    <Link
                      href={{ pathname: '/account/garage', query: { add: id } }}
                      className="flex w-full flex-col items-start gap-2 rounded-xl border border-border p-3 text-sm font-semibold transition sm:flex-row sm:items-center sm:gap-3 hover:-translate-y-0.5 hover:border-primary motion-reduce:transform-none"
                      data-testid={`garage-add-${key}`}
                    >
                      <CategoryIcon
                        icon={look.icon}
                        tint={look.tint}
                        className="size-9 rounded-xl"
                      />
                      {kind === 'HOME' ? t('home') : name}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </Section>
      {garage.items.map((item) => (
        <GarageCard
          key={item.id}
          item={item}
          category={categoryOf.get(item.categoryId)}
          currency={garage.currency}
          locale={locale}
        />
      ))}
      <Card className="text-xs text-muted-foreground">{t('note')}</Card>
    </>
  );
}

async function Form({
  category,
  item,
}: {
  readonly category: GarageCategory;
  readonly item: GarageItem | null;
}) {
  const [t, { market, locale }, schema, places] = await Promise.all([
    getTranslations('web.garage'),
    pageContext(),
    loadCategorySchema(category.id),
    category.kind === 'HOME' ? placeLevels(item) : null,
  ]);
  if (!schema) notFound();
  const title = item
    ? (item.name ?? item.title)
    : category.kind === 'HOME'
      ? t('home')
      : category.name;
  return (
    <>
      <Section title={title} description={t(item ? 'form.editHint' : 'form.addHint')}>
        {null}
      </Section>
      <GarageForm
        key={item?.id ?? category.id}
        categoryId={category.id}
        item={item}
        attributes={garageFields(schema.attributes, category)}
        dates={category.dates}
        places={places}
        market={market}
        locale={locale}
      />
    </>
  );
}

/** Evin yeri: ilk düzeyin listesi ve kayıtlı zincirin alt düzeyleri. */
async function placeLevels(item: GarageItem | null) {
  const chain = item?.place ?? [];
  const lists = await Promise.all([loadPlaces(), ...chain.map((place) => loadPlaces(place.id))]);
  return {
    lists: lists.filter((list) => list.length > 0),
    selected: chain.map((place) => place.id),
  };
}
