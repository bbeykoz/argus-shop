'use client';

import { IDLE, type FormState } from '@argus/bff';
import { useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';
import {
  DSA_DECISIONS,
  PENALTY_LEVELS,
  PENALTY_REASONS,
  REJECT_CODES,
  type PenaltyLevel,
} from '../../lib/penalties';
import {
  applyPenaltyAction,
  decideAppealAction,
  resolveDsaAction,
  revokePenaltyAction,
} from '../../server/actions/penalties';
import {
  CheckboxField,
  FormAlert,
  initial,
  SelectField,
  SubmitButton,
  TextareaField,
  TextField,
} from '../form-parts';

/**
 * Yaptırım formu (ADR-0048): görevli seviyeyi seçer, sistem geçmişe göre önerir (varsayılan seçili).
 * Gerekçe kullanıcıya gider (DSA md. 17): olgular ve dayanak yazılmalı.
 */
export function PenaltyForm({
  market,
  userId,
  suggested,
  maxDays,
  defaultDays,
  listingId,
}: {
  readonly market: string;
  readonly userId: string;
  readonly suggested: PenaltyLevel;
  readonly maxDays: number;
  readonly defaultDays: { readonly RESTRICTION: number; readonly SUSPENSION: number };
  readonly listingId?: string;
}) {
  const t = useTranslations();
  const [state, action] = useActionState<FormState, FormData>(
    applyPenaltyAction.bind(null, market, userId, maxDays),
    IDLE,
  );
  return (
    <form action={action} className="flex flex-col gap-3" noValidate data-testid="penalty-form">
      <FormAlert state={state} />
      <SelectField
        name="level"
        label={t('admin.penalties.form.level')}
        hint={t('admin.penalties.form.suggested', {
          level: t(`penalties.levels.${suggested}`),
        })}
        state={state}
        defaultValue={suggested}
      >
        {PENALTY_LEVELS.map((level) => (
          <option key={level} value={level}>
            {t(`penalties.levels.${level}`)}
          </option>
        ))}
      </SelectField>
      <SelectField
        name="reason"
        label={t('admin.penalties.form.reason')}
        state={state}
        defaultValue="OFF_PLATFORM"
      >
        {PENALTY_REASONS.map((reason) => (
          <option key={reason} value={reason}>
            {t(`penalties.reasons.${reason}`)}
          </option>
        ))}
      </SelectField>
      <TextField
        name="days"
        type="number"
        min={1}
        max={maxDays}
        label={t('admin.penalties.form.days')}
        hint={t('admin.penalties.form.daysHint', {
          restriction: defaultDays.RESTRICTION,
          suspension: defaultDays.SUSPENSION,
          max: maxDays,
        })}
        state={state}
      />
      <TextareaField
        name="statement"
        label={t('admin.penalties.form.statement')}
        hint={t('admin.penalties.form.statementHint')}
        state={state}
        rows={4}
        defaultValue={initial(state, 'statement')}
      />
      {listingId ? <input type="hidden" name="listingId" value={listingId} /> : null}
      <div>
        <SubmitButton>{t('admin.penalties.form.submit')}</SubmitButton>
      </div>
    </form>
  );
}

export function RevokeForm({
  market,
  penaltyId,
}: {
  readonly market: string;
  readonly penaltyId: string;
}) {
  const t = useTranslations('admin.penalties.revoke');
  const [state, action] = useActionState<FormState, FormData>(
    revokePenaltyAction.bind(null, market, penaltyId),
    IDLE,
  );
  return (
    <form action={action} className="flex flex-col gap-2" noValidate data-testid="penalty-revoke">
      <FormAlert state={state} />
      <TextField name="note" label={t('note')} state={state} />
      <div>
        <SubmitButton variant="outline">{t('submit')}</SubmitButton>
      </div>
    </form>
  );
}

export function AppealDecisionForm({
  market,
  appealId,
}: {
  readonly market: string;
  readonly appealId: string;
}) {
  const t = useTranslations('admin.appeals.form');
  const [state, action] = useActionState<FormState, FormData>(
    decideAppealAction.bind(null, market, appealId),
    IDLE,
  );
  return (
    <form action={action} className="flex flex-col gap-3" noValidate data-testid="appeal-decision">
      <FormAlert state={state} />
      <SelectField name="outcome" label={t('outcome')} state={state} defaultValue="UPHELD">
        <option value="UPHELD">{t('UPHELD')}</option>
        <option value="REVOKED">{t('REVOKED')}</option>
      </SelectField>
      <TextareaField
        name="note"
        label={t('note')}
        hint={t('noteHint')}
        state={state}
        rows={3}
        defaultValue={initial(state, 'note')}
      />
      <div>
        <SubmitButton>{t('submit')}</SubmitButton>
      </div>
    </form>
  );
}

/**
 * DSA kararı (ADR-0048, ADR-0065). İçerik kaldırılırken "yaptırım da uygula" işaretlenirse
 * yaptırım alanları açılır; yaptırım bildirime ve ilana bağlanır. Sistem önerisi seçili gelir.
 */
export function DsaResolveForm({
  market,
  noticeId,
  suggested,
  maxDays,
  defaultDays,
}: {
  readonly market: string;
  readonly noticeId: string;
  readonly suggested: PenaltyLevel;
  readonly maxDays: number;
  readonly defaultDays: { readonly RESTRICTION: number; readonly SUSPENSION: number };
}) {
  const t = useTranslations();
  const [state, action] = useActionState<FormState, FormData>(
    resolveDsaAction.bind(null, market, noticeId, maxDays),
    IDLE,
  );
  const [decision, setDecision] = useState(state.values?.decision ?? 'CONTENT_REMOVED');
  const [withPenalty, setWithPenalty] = useState(state.values?.withPenalty === 'on');
  const removing = decision === 'CONTENT_REMOVED';
  return (
    <form
      action={action}
      className="flex flex-col gap-3"
      noValidate
      data-testid="dsa-resolve"
      onChange={(event) => {
        const target = event.target as unknown as HTMLInputElement | HTMLSelectElement;
        if (target.name === 'decision') setDecision(target.value);
        if (target.name === 'withPenalty') setWithPenalty((target as HTMLInputElement).checked);
      }}
    >
      <FormAlert state={state} />
      <SelectField
        name="decision"
        label={t('admin.dsa.form.decision')}
        state={state}
        defaultValue="CONTENT_REMOVED"
      >
        {DSA_DECISIONS.map((option) => (
          <option key={option} value={option}>
            {t(`dsa.decisions.${option}`)}
          </option>
        ))}
      </SelectField>
      {removing ? (
        <SelectField
          name="rejectCode"
          label={t('admin.dsa.form.rejectCode')}
          hint={t('admin.dsa.form.rejectCodeHint')}
          state={state}
          defaultValue="PROHIBITED_ITEM"
        >
          {REJECT_CODES.map((code) => (
            <option key={code} value={code}>
              {t(`listing.rejectReasons.${code}`)}
            </option>
          ))}
        </SelectField>
      ) : null}
      <TextareaField
        name="note"
        label={t('admin.dsa.form.note')}
        hint={t('admin.dsa.form.noteHint')}
        state={state}
        rows={4}
        defaultValue={initial(state, 'note')}
      />
      {removing ? (
        <div className="flex flex-col gap-3 rounded-md border p-3" data-testid="dsa-penalty">
          <CheckboxField name="withPenalty" label={t('admin.dsa.form.withPenalty')} state={state} />
          <p className="text-xs text-muted-foreground">{t('admin.dsa.form.withPenaltyHint')}</p>
          {withPenalty ? (
            <>
              <SelectField
                name="penalty.level"
                label={t('admin.penalties.form.level')}
                hint={t('admin.penalties.form.suggested', {
                  level: t(`penalties.levels.${suggested}`),
                })}
                state={state}
                defaultValue={suggested}
              >
                {PENALTY_LEVELS.map((level) => (
                  <option key={level} value={level}>
                    {t(`penalties.levels.${level}`)}
                  </option>
                ))}
              </SelectField>
              <SelectField
                name="penalty.reason"
                label={t('admin.penalties.form.reason')}
                state={state}
                defaultValue="PROHIBITED_ITEM"
              >
                {PENALTY_REASONS.map((reason) => (
                  <option key={reason} value={reason}>
                    {t(`penalties.reasons.${reason}`)}
                  </option>
                ))}
              </SelectField>
              <TextField
                name="penalty.days"
                type="number"
                min={1}
                max={maxDays}
                label={t('admin.penalties.form.days')}
                hint={t('admin.penalties.form.daysHint', {
                  restriction: defaultDays.RESTRICTION,
                  suspension: defaultDays.SUSPENSION,
                  max: maxDays,
                })}
                state={state}
              />
              <TextareaField
                name="penalty.statement"
                label={t('admin.penalties.form.statement')}
                hint={t('admin.penalties.form.statementHint')}
                state={state}
                rows={3}
                defaultValue={initial(state, 'penalty.statement')}
              />
            </>
          ) : null}
        </div>
      ) : null}
      <div>
        <SubmitButton>{t('admin.dsa.form.submit')}</SubmitButton>
      </div>
    </form>
  );
}
