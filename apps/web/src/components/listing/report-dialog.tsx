'use client';

import { Button, buttonVariants, Field, fieldAria, Textarea } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState, useRef } from 'react';
import { Link } from '../../i18n/navigation';
import { IDLE } from '../../lib/form-state';
import { reportListingAction } from '../../server/actions/engagement';
import { FormAlert, SubmitButton } from '../form-parts';

const REASONS = [
  'PROHIBITED',
  'FRAUD',
  'WRONG_CATEGORY',
  'DUPLICATE',
  'OFFENSIVE',
  'IP_INFRINGEMENT',
  'OTHER',
] as const;

/** İlanı şikâyet et: hazır neden ve isteğe bağlı açıklama (Diğer'de zorunlu). */
export function ReportDialog({
  listingId,
  loginHref,
}: {
  readonly listingId: string;
  readonly loginHref?: string;
}) {
  const t = useTranslations('web.report');
  const tReason = useTranslations('listing.reports.reasons');
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, action] = useActionState(reportListingAction.bind(null, listingId), IDLE);

  if (loginHref) {
    return (
      <Link
        href={loginHref as never}
        className={buttonVariants({ variant: 'link', size: 'sm' })}
        data-testid="report-login"
      >
        {t('open')}
      </Link>
    );
  }
  const noteError = state.fields?.note;
  return (
    <>
      <Button
        type="button"
        variant="link"
        size="sm"
        data-testid="report-open"
        onClick={() => dialog.current?.showModal()}
      >
        {t('open')}
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby="report-title"
        className="w-[min(32rem,calc(100vw-2rem))] rounded-xl border border-border bg-card p-0 text-foreground backdrop:bg-black/50"
      >
        {state.status === 'success' ? (
          <div className="flex flex-col gap-4 p-6">
            <FormAlert state={state} />
            <Button type="button" variant="outline" onClick={() => dialog.current?.close()}>
              {t('close')}
            </Button>
          </div>
        ) : (
          <form action={action} className="flex flex-col gap-4 p-6" data-testid="report-form">
            <h2 id="report-title" className="text-lg font-semibold">
              {t('title')}
            </h2>
            <p className="text-sm text-muted-foreground">{t('intro')}</p>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-medium">{t('reason')}</legend>
              {REASONS.map((reason) => (
                <label key={reason} className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="reason"
                    value={reason}
                    required
                    defaultChecked={state.values?.reason === reason}
                  />
                  {tReason(reason)}
                </label>
              ))}
            </fieldset>
            <Field id="report-note" label={t('note')} hint={t('noteHint')} error={noteError}>
              <Textarea
                name="note"
                rows={3}
                maxLength={1000}
                defaultValue={state.values?.note}
                {...fieldAria('report-note', noteError, t('noteHint'))}
              />
            </Field>
            <FormAlert state={state} />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => dialog.current?.close()}>
                {t('cancel')}
              </Button>
              <SubmitButton variant="danger">{t('submit')}</SubmitButton>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}
