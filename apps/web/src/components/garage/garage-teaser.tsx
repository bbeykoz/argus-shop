import { buttonVariants } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { Link } from '../../i18n/navigation';
import { GarageScene } from './garage-scene';

/** Vasıta ve emlak sayfasındaki davet: "Aracınız bugün kaç para eder?" */
export async function GarageTeaser() {
  const t = await getTranslations('web.garage.teaser');
  return (
    <section
      aria-labelledby="garage-teaser"
      className="grid overflow-hidden rounded-3xl border border-border bg-card sm:grid-cols-[1.1fr_1fr]"
      data-testid="garage-teaser"
    >
      <div className="flex flex-col items-start justify-center gap-3 p-6 sm:p-8">
        <h2 id="garage-teaser" className="text-2xl font-extrabold tracking-tight sm:text-3xl">
          {t('title')}
        </h2>
        <p className="text-sm text-muted-foreground sm:text-base">{t('text')}</p>
        <Link href="/account/garage" prefetch={false} className={buttonVariants()}>
          {t('action')}
        </Link>
      </div>
      <GarageScene shape="car" seed="argus" />
    </section>
  );
}
