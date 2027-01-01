import { buttonVariants } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { Link } from '../../i18n/navigation';
import { loadOutfitRails } from '../../server/outfits';

/** Mağazalar sayfasında kombin tanıtımı; üç parçanın ürünü yoksa çizilmez. */
export async function OutfitTeaser() {
  const rails = await loadOutfitRails('women', {}, ['top', 'bottom', 'shoes']);
  if (rails.length < 3) return null;
  const t = await getTranslations('web.outfits.teaser');
  return (
    <section
      aria-labelledby="outfit-teaser"
      className="grid items-center gap-6 overflow-hidden rounded-3xl border border-border bg-card p-6 sm:grid-cols-[1.1fr_1fr] sm:p-8"
      data-testid="outfit-teaser"
    >
      <div className="flex flex-col items-start gap-3">
        <h2 id="outfit-teaser" className="text-2xl font-extrabold tracking-tight sm:text-3xl">
          {t('title')}
        </h2>
        <p className="text-sm text-muted-foreground sm:text-base">{t('text')}</p>
        <Link href="/outfit" prefetch={false} className={buttonVariants()}>
          {t('cta')}
        </Link>
      </div>
      <div aria-hidden className="flex justify-center">
        {rails.map(({ slot, products }, i) => (
          <span
            key={slot}
            className={`aspect-[3/4] w-28 overflow-hidden rounded-2xl border-4 border-card-solid bg-muted shadow-xl shadow-black/30 sm:w-36 ${
              ['-rotate-6', '-mx-4 translate-y-3 z-10', 'rotate-6'][i]
            }`}
          >
            {products[0]!.cover ? (
              // Depodaki 320 px küçük görsel; süs.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={products[0]!.cover}
                alt=""
                width={144}
                height={192}
                loading="lazy"
                className="size-full object-cover"
              />
            ) : null}
          </span>
        ))}
      </div>
    </section>
  );
}
