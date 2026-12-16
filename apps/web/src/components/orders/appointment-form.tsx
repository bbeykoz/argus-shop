'use client';

import { Card, Field, fieldAria, Input, Select } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { IDLE, type FormState } from '@argus/bff';
import type { AppointmentView } from '../../lib/orders';
import { appointmentAction } from '../../server/actions/orders';
import { FormAlert, SubmitButton } from '../form-parts';

/**
 * Kapora randevusu (Faz 8h, ADR-0060): satıcı noter veya tapu randevusunu girer ya da randevu
 * saatine kadar değiştirir. Tarih-saat market saat dilimindedir; sınırlar sunucuda da denetlenir.
 */
export function AppointmentForm({
  orderId,
  current,
  min,
  max,
  currentLocal,
  left,
}: {
  readonly orderId: string;
  readonly current: AppointmentView;
  /** `datetime-local` alt ve üst sınırı (market saat diliminde). */
  readonly min: string;
  readonly max: string;
  /** Girilmiş randevu (`datetime-local` biçiminde). */
  readonly currentLocal: string | null;
  /** Kalan değişiklik hakkı; ilk girişte null. */
  readonly left: number | null;
}) {
  const t = useTranslations('web.orders.appointment');
  const [state, action] = useActionState(appointmentAction.bind(null, orderId), IDLE as FormState);
  const values = state.values ?? {};
  if (left === 0) {
    return (
      <Card className="text-sm text-muted-foreground" data-testid="appointment-locked">
        {t('noChangesLeft')}
      </Card>
    );
  }
  return (
    <Card className="flex flex-col gap-3" data-testid="appointment-form">
      <h2 className="font-semibold">{current.at ? t('changeTitle') : t('setTitle')}</h2>
      <p className="text-sm text-muted-foreground">
        {left === null ? t('setHint') : t('changeHint', { count: left })}
      </p>
      <form action={action} className="flex flex-col gap-3">
        <Field id="appointment-kind" label={t('kind')} error={state.fields?.kind}>
          <Select
            name="kind"
            defaultValue={values.kind ?? current.kind ?? 'NOTARY'}
            {...fieldAria('appointment-kind', state.fields?.kind)}
          >
            {(['NOTARY', 'LAND_REGISTRY'] as const).map((kind) => (
              <option key={kind} value={kind}>
                {t(`kinds.${kind}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="appointment-at" label={t('at')} hint={t('atHint')} error={state.fields?.at}>
          <Input
            type="datetime-local"
            name="at"
            min={min}
            max={max}
            required
            defaultValue={values.at ?? currentLocal ?? undefined}
            {...fieldAria('appointment-at', state.fields?.at, true)}
          />
        </Field>
        <Field
          id="appointment-note"
          label={t('note')}
          hint={t('noteHint')}
          error={state.fields?.note}
        >
          <Input
            name="note"
            minLength={3}
            maxLength={200}
            required
            defaultValue={values.note ?? current.note ?? ''}
            {...fieldAria('appointment-note', state.fields?.note, true)}
          />
        </Field>
        <FormAlert state={state} />
        <SubmitButton data-testid="appointment-submit">{t('save')}</SubmitButton>
      </form>
    </Card>
  );
}
