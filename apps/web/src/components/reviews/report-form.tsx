'use client';

import { IDLE, type FormState } from '@argus/bff';
import { Field, fieldAria, Input, Select } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { REPORT_REASONS } from '../../lib/reviews';
import { reportReviewAction } from '../../server/actions/reviews';
import { FormAlert, SubmitButton } from '../form-parts';

type ReportAction = (id: string, state: FormState, form: FormData) => Promise<FormState>;

/**
 * Yorum (Faz 8i) ya da soru (giydirme e3) şikâyeti: açılır form; gönderilince yalnızca sonuç
 * mesajı kalır.
 */
export function ReportForm({
  subjectId,
  report = reportReviewAction,
}: {
  readonly subjectId: string;
  readonly report?: ReportAction;
}) {
  const t = useTranslations('web.reviews.report');
  const tReasons = useTranslations('review.reportReasons');
  const [state, action] = useActionState(report.bind(null, subjectId), IDLE as FormState);
  const id = (name: string) => `report-${name}-${subjectId}`;
  if (state.status === 'success') return <FormAlert state={state} />;
  return (
    <details className="text-sm" data-testid="review-report">
      <summary className="cursor-pointer text-xs text-muted-foreground hover:underline">
        {t('open')}
      </summary>
      <form action={action} className="mt-2 flex flex-col gap-3">
        <Field id={id('reason')} label={t('reason')} error={state.fields?.reason}>
          <Select
            name="reason"
            defaultValue={state.values?.reason ?? 'OFFENSIVE'}
            {...fieldAria(id('reason'), state.fields?.reason)}
          >
            {REPORT_REASONS.map((reason) => (
              <option key={reason} value={reason}>
                {tReasons(reason)}
              </option>
            ))}
          </Select>
        </Field>
        <Field id={id('note')} label={t('note')} hint={t('noteHint')} error={state.fields?.note}>
          <Input
            name="note"
            maxLength={500}
            defaultValue={state.values?.note ?? ''}
            {...fieldAria(id('note'), state.fields?.note, true)}
          />
        </Field>
        <div>
          <SubmitButton variant="outline" size="sm" data-testid="review-report-submit">
            {t('submit')}
          </SubmitButton>
        </div>
        <FormAlert state={state} />
      </form>
    </details>
  );
}
