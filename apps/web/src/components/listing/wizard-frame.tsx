import { Alert, cn } from '@argus/ui';
import type { ListingStatus } from '@argus/types';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Link } from '../../i18n/navigation';
import type { WizardStep } from '../../lib/listing-wizard';

interface FrameProps {
  /** Taslak henüz yoksa (yeni ilan) adımlar bağlantı değildir. */
  readonly listingId: string | null;
  readonly steps: readonly WizardStep[];
  readonly current: WizardStep;
  readonly status: ListingStatus | null;
  readonly rejectCode?: string | null;
  readonly rejectReason?: string | null;
  readonly children: ReactNode;
}

const LIVE: readonly ListingStatus[] = ['ACTIVE', 'PASSIVE', 'PENDING_REVIEW'];

const pill = (active: boolean) =>
  cn(
    'flex items-center gap-2 whitespace-nowrap rounded-full px-3 py-1.5 text-sm',
    active ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground',
  );

/** Sihirbazın başlığı, adım çubuğu ve duruma göre uyarılar. */
export async function WizardFrame({
  listingId,
  steps,
  current,
  status,
  rejectCode,
  rejectReason,
  children,
}: FrameProps) {
  const t = await getTranslations('web.wizard');
  const tListing = await getTranslations('listing');
  const index = steps.indexOf(current);
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">
          {status && status !== 'DRAFT' ? t('editTitle') : t('title')}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t('progress', { current: index + 1, total: steps.length })}
        </p>
      </div>
      <nav aria-label={t('stepsLabel')}>
        <ol className="flex gap-1 overflow-x-auto pb-1" data-testid="wizard-steps">
          {steps.map((step, i) => {
            const active = step === current;
            const className = pill(active);
            const label = (
              <>
                <span aria-hidden className="font-semibold">
                  {i + 1}
                </span>
                {t(`steps.${step}`)}
              </>
            );
            return (
              <li key={step}>
                {listingId && !active ? (
                  <Link
                    href={{
                      pathname: '/post-listing/[id]',
                      params: { id: listingId },
                      query: { step },
                    }}
                    className={cn(className, 'hover:bg-muted/70 hover:text-foreground')}
                  >
                    {label}
                  </Link>
                ) : (
                  <span className={className} aria-current={active ? 'step' : undefined}>
                    {label}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </nav>
      {status && LIVE.includes(status) ? <Alert>{t('liveNotice')}</Alert> : null}
      {status === 'REJECTED' && rejectCode ? (
        <Alert tone="warning" data-testid="reject-notice">
          <p className="font-semibold">
            {t('rejected', { reason: tListing(`rejectReasons.${rejectCode}`) })}
          </p>
          {rejectReason ? <p className="mt-1 whitespace-pre-line">{rejectReason}</p> : null}
        </Alert>
      ) : null}
      {children}
    </div>
  );
}
