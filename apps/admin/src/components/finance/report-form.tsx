'use client';

import { IDLE, type FormState } from '@argus/bff';
import { useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';
import type { ReportKind } from '../../lib/finance-reports';
import { requestReportAction } from '../../server/actions/finance-reports';
import { FormAlert, SelectField, SubmitButton, TextField } from '../form-parts';

/** Rapor isteği (ADR-0054): DAC7'de yıl, diğerlerinde tarih aralığı. */
export function ReportForm({
  market,
  kinds,
  currentYear,
}: {
  readonly market: string;
  readonly kinds: readonly ReportKind[];
  readonly currentYear: number;
}) {
  const t = useTranslations('admin.financeReports');
  const [state, action] = useActionState<FormState, FormData>(
    requestReportAction.bind(null, market),
    IDLE,
  );
  const [kind, setKind] = useState<ReportKind>(kinds[0] ?? 'COMMISSION');
  const hints: Record<ReportKind, string> = {
    COMMISSION: t('request.hint'),
    SETTLEMENT: t('request.settlementHint'),
    ADS: t('request.adsHint'),
    DAC7: t('request.dac7Hint'),
  };
  const hint = hints[kind];
  return (
    <form action={action} className="flex flex-col gap-4" noValidate data-testid="report-form">
      <FormAlert state={state} />
      <div className="flex flex-wrap items-end gap-3">
        <SelectField
          name="kind"
          label={t('request.kind')}
          state={state}
          defaultValue={kind}
          onChange={(event) => setKind(event.target.value as ReportKind)}
          className="w-64"
        >
          {kinds.map((item) => (
            <option key={item} value={item}>
              {t(`kind.${item}`)}
            </option>
          ))}
        </SelectField>
        {kind === 'DAC7' ? (
          <TextField
            name="year"
            type="number"
            label={t('request.year')}
            state={state}
            defaultValue={String(currentYear)}
            min={2023}
            max={currentYear}
            className="w-32"
          />
        ) : (
          <>
            <TextField
              name="from"
              type="date"
              label={t('request.from')}
              state={state}
              className="w-44"
            />
            <TextField
              name="to"
              type="date"
              label={t('request.to')}
              state={state}
              className="w-44"
            />
          </>
        )}
        <SubmitButton>{t('request.submit')}</SubmitButton>
      </div>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </form>
  );
}
