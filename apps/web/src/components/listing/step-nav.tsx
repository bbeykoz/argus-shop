'use client';

import { Alert, Button, buttonVariants } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState, useTransition, type ReactNode } from 'react';
import { Link, useRouter } from '../../i18n/navigation';
import type { FormState } from '../../lib/form-state';
import { nextStep, previousStep, type WizardStep } from '../../lib/listing-wizard';
import type { ListingResult } from '../../server/actions/listings';

export interface StepContext {
  readonly listingId: string;
  readonly steps: readonly WizardStep[];
  readonly step: WizardStep;
}

/**
 * Adım kaydı: kaydeder, başarılıysa sonraki adıma geçer; hata durumunu (alan hataları dahil)
 * forma verir. Sunucu sayfası yeniden çizilir, adımlar güncel ilanla açılır.
 */
export function useStepSave({ listingId, steps, step }: StepContext) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [state, setState] = useState<FormState<ListingResult>>({ status: 'idle' });

  const go = (target: WizardStep) =>
    router.push({
      pathname: '/post-listing/[id]',
      params: { id: listingId },
      query: { step: target },
    });

  const save = (
    run: () => Promise<FormState<ListingResult>>,
    target: WizardStep = nextStep(step, steps),
  ) =>
    start(async () => {
      const result = await run();
      setState(result);
      if (result.status !== 'error') go(target);
    });

  return { pending, state, setState, save, go };
}

/** Adımın altındaki geri / devam düğmeleri ve genel hata. */
export function StepFooter({
  context,
  pending,
  state,
  submitLabel,
  extra,
}: {
  readonly context: StepContext | null;
  readonly pending: boolean;
  readonly state: FormState<unknown>;
  readonly submitLabel?: ReactNode;
  readonly extra?: ReactNode;
}) {
  const t = useTranslations('web.wizard');
  const back = context ? previousStep(context.step, context.steps) : null;
  return (
    <div className="flex flex-col gap-3">
      {state.status === 'error' && state.message ? (
        <Alert tone="danger" data-testid="step-error">
          {state.message}
        </Alert>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {context && back ? (
          <Link
            href={{
              pathname: '/post-listing/[id]',
              params: { id: context.listingId },
              query: { step: back },
            }}
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('back')}
          </Link>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-3">
          {extra}
          <Button type="submit" disabled={pending} aria-busy={pending} data-testid="step-next">
            {submitLabel ?? t('next')}
          </Button>
        </div>
      </div>
    </div>
  );
}
