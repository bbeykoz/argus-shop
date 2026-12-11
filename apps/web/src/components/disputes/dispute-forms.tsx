'use client';

import type { Carrier } from '@argus/config';
import { Alert, Button, Card, Field, fieldAria, Select, Textarea } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';
import { IDLE, type FormState } from '@argus/bff';
import { evidenceRequired, type DisputeReason, type EvidenceLimits } from '../../lib/disputes';
import type { PlaceView } from '../../lib/listing-api';
import {
  acceptDisputeAction,
  appealDisputeAction,
  contestDisputeAction,
  openDisputeAction,
  rejectReturnAction,
  returnReceivedAction,
  shipReturnAction,
  withdrawDisputeAction,
} from '../../server/actions/disputes';
import { FormAlert, SubmitButton } from '../form-parts';
import { PlacePicker, TextInput } from '../orders/address-fields';
import { EvidenceField } from './evidence-field';

type Bound = (state: FormState, form: FormData) => Promise<FormState>;

/** Alıcı sorun bildirir: sebep, açıklama, kanıtlar (sebebe göre zorunlu). */
export function OpenDisputeForm({
  orderId,
  reasons,
  limits,
}: {
  readonly orderId: string;
  readonly reasons: readonly DisputeReason[];
  readonly limits: EvidenceLimits;
}) {
  const t = useTranslations('web.disputes');
  const tr = useTranslations('dispute.reasons');
  const [state, action] = useActionState(
    openDisputeAction.bind(null, orderId) as Bound,
    IDLE as FormState,
  );
  const [reason, setReason] = useState<DisputeReason | undefined>(
    (state.values?.reason as DisputeReason | undefined) ?? reasons[0],
  );
  const [busy, setBusy] = useState(false);
  const error = state.fields?.description;
  return (
    <Card className="flex flex-col gap-3" data-testid="dispute-open-form">
      <h2 className="font-semibold">{t('open.title')}</h2>
      <p className="text-sm text-muted-foreground">{t('open.hint')}</p>
      <form action={action} className="flex flex-col gap-3">
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-medium">{t('open.reason')}</legend>
          {reasons.map((option) => (
            <label key={option} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="reason"
                value={option}
                checked={reason === option}
                onChange={() => setReason(option)}
                data-testid={`dispute-reason-${option}`}
              />
              {tr(option)}
            </label>
          ))}
        </fieldset>
        <Field id="dispute-description" label={t('open.description')} error={error}>
          <Textarea
            name="description"
            rows={5}
            minLength={10}
            maxLength={2000}
            required
            defaultValue={state.values?.description}
            {...fieldAria('dispute-description', error)}
            data-testid="dispute-description"
          />
        </Field>
        <EvidenceField
          orderId={orderId}
          limits={limits}
          required={reason ? evidenceRequired(reason) : true}
          onBusyChange={setBusy}
        />
        <Alert tone="info">{t('open.notice')}</Alert>
        <FormAlert state={state} />
        <SubmitButton variant="trust" disabled={busy} data-testid="dispute-open-submit">
          {t('open.submit')}
        </SubmitButton>
      </form>
    </Card>
  );
}

type StatementKind = 'contest' | 'rejectReturn' | 'appeal';

const STATEMENT_ACTIONS = {
  contest: contestDisputeAction,
  rejectReturn: rejectReturnAction,
  appeal: appealDisputeAction,
} as const;

/** Açıklamalı başvuru: satıcının itirazı, iadeye itiraz (kanıtlı) veya karara itiraz. */
export function StatementForm({
  orderId,
  kind,
  limits,
}: {
  readonly orderId: string;
  readonly kind: StatementKind;
  readonly limits: EvidenceLimits;
}) {
  const t = useTranslations('web.disputes');
  const [state, action] = useActionState(
    STATEMENT_ACTIONS[kind].bind(null, orderId) as Bound,
    IDLE as FormState,
  );
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const evidence = kind !== 'appeal';
  const error = state.fields?.statement;
  const id = `dispute-${kind}`;
  if (!open) {
    return (
      <Button
        type="button"
        variant="outline"
        onClick={() => setOpen(true)}
        data-testid={`${id}-open`}
      >
        {t(`${kind}.button`)}
      </Button>
    );
  }
  return (
    <Card className="flex flex-col gap-3" data-testid={`${id}-form`}>
      <h2 className="font-semibold">{t(`${kind}.title`)}</h2>
      <p className="text-sm text-muted-foreground">{t(`${kind}.hint`)}</p>
      <form action={action} className="flex flex-col gap-3">
        <Field id={`${id}-statement`} label={t('statement')} error={error}>
          <Textarea
            name="statement"
            rows={5}
            minLength={10}
            maxLength={2000}
            required
            defaultValue={state.values?.statement}
            {...fieldAria(`${id}-statement`, error)}
            data-testid={`${id}-statement`}
          />
        </Field>
        {evidence ? (
          <EvidenceField orderId={orderId} limits={limits} required onBusyChange={setBusy} />
        ) : null}
        <FormAlert state={state} />
        <div className="flex gap-2">
          <SubmitButton variant="trust" disabled={busy} data-testid={`${id}-submit`}>
            {t(`${kind}.submit`)}
          </SubmitButton>
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
            {t('cancel')}
          </Button>
        </div>
      </form>
    </Card>
  );
}

/**
 * Satıcı talebi kabul eder. Ürün geri gelecekse iade adresi istenir (alıcı ürünü platform
 * koduyla bu adrese yollar); gelmeyecekse onaydan sonra alıcıya iade yapılır.
 */
export function AcceptForm({
  orderId,
  needsReturn,
  regions,
  postalCode,
}: {
  readonly orderId: string;
  readonly needsReturn: boolean;
  readonly regions: readonly PlaceView[];
  readonly postalCode: { readonly pattern: string; readonly required: boolean };
}) {
  const t = useTranslations('web.disputes');
  const tOrders = useTranslations('web.orders');
  const [state, action] = useActionState(
    acceptDisputeAction.bind(null, orderId, needsReturn) as Bound,
    IDLE as FormState,
  );
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <Button
        type="button"
        variant="trust"
        onClick={() => setOpen(true)}
        data-testid="dispute-accept-open"
      >
        {t('accept.button')}
      </Button>
    );
  }
  return (
    <Card className="flex flex-col gap-3" data-testid="dispute-accept-form">
      <h2 className="font-semibold">{t('accept.title')}</h2>
      <Alert tone="warning">{t(needsReturn ? 'accept.hintReturn' : 'accept.hintRefund')}</Alert>
      <form action={action} className="flex flex-col gap-3">
        {needsReturn ? (
          <>
            <h3 className="text-sm font-semibold">{t('accept.address')}</h3>
            <TextInput
              name="address.fullName"
              label={tOrders('checkout.fullName')}
              state={state}
              required
            />
            <TextInput
              name="address.phone"
              label={tOrders('checkout.phone')}
              state={state}
              type="tel"
              autoComplete="tel"
              required
            />
            <PlacePicker regions={regions} state={state} />
            <TextInput
              name="address.neighborhood"
              label={tOrders('checkout.neighborhood')}
              state={state}
            />
            <TextInput
              name="address.line"
              label={tOrders('checkout.line')}
              state={state}
              autoComplete="street-address"
              required
            />
            <TextInput
              name="address.postalCode"
              label={tOrders('checkout.postalCode')}
              state={state}
              inputMode="numeric"
              autoComplete="postal-code"
              pattern={postalCode.pattern}
              required={postalCode.required}
            />
          </>
        ) : null}
        <FormAlert state={state} />
        <div className="flex gap-2">
          <SubmitButton variant="trust" data-testid="dispute-accept-submit">
            {t('accept.submit')}
          </SubmitButton>
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
            {t('cancel')}
          </Button>
        </div>
      </form>
    </Card>
  );
}

/** Alıcı iade için platform gönderi kodu alır (kargo bedeli kararla belirlenir, ADR-0045). */
export function ShipReturnForm({
  orderId,
  carriers,
}: {
  readonly orderId: string;
  readonly carriers: readonly Carrier[];
}) {
  const t = useTranslations('web.disputes');
  const tOrders = useTranslations('web.orders');
  const [state, action] = useActionState(
    shipReturnAction.bind(null, orderId) as Bound,
    IDLE as FormState,
  );
  const error = state.fields?.carrier;
  return (
    <Card className="flex flex-col gap-3" data-testid="dispute-return-form">
      <h2 className="font-semibold">{t('shipReturn.title')}</h2>
      <p className="text-sm text-muted-foreground">{t('shipReturn.hint')}</p>
      <form action={action} className="flex flex-col gap-3">
        <Field id="return-carrier" label={tOrders('checkout.carrier')} error={error}>
          <Select
            name="carrier"
            defaultValue={state.values?.carrier ?? carriers[0]}
            {...fieldAria('return-carrier', error)}
            data-testid="return-carrier"
          >
            {carriers.map((carrier) => (
              <option key={carrier} value={carrier}>
                {tOrders(`carriers.${carrier}`)}
              </option>
            ))}
          </Select>
        </Field>
        <FormAlert state={state} />
        <SubmitButton variant="trust" data-testid="dispute-return-submit">
          {t('shipReturn.submit')}
        </SubmitButton>
      </form>
    </Card>
  );
}

type ConfirmKind = 'withdraw' | 'returnReceived';

const CONFIRM_ACTIONS = {
  withdraw: withdrawDisputeAction,
  returnReceived: returnReceivedAction,
} as const;

/** Geri alınamayan tek adımlı işlem: önce uyarı, sonra onay. */
export function ConfirmAction({
  orderId,
  kind,
}: {
  readonly orderId: string;
  readonly kind: ConfirmKind;
}) {
  const t = useTranslations('web.disputes');
  const [confirming, setConfirming] = useState(false);
  const [state, action] = useActionState(
    async (): Promise<FormState> => CONFIRM_ACTIONS[kind](orderId),
    IDLE as FormState,
  );
  if (!confirming) {
    return (
      <Button
        type="button"
        variant={kind === 'withdraw' ? 'outline' : 'trust'}
        onClick={() => setConfirming(true)}
        data-testid={`dispute-${kind}`}
      >
        {t(`${kind}.button`)}
      </Button>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-2">
      <Alert tone="warning">{t(`${kind}.confirm`)}</Alert>
      <FormAlert state={state} />
      <div className="flex gap-2">
        <SubmitButton variant="trust" data-testid={`dispute-${kind}-confirm`}>
          {t('yes')}
        </SubmitButton>
        <Button type="button" variant="ghost" onClick={() => setConfirming(false)}>
          {t('cancel')}
        </Button>
      </div>
    </form>
  );
}
