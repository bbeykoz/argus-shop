'use client';

import { IDLE, type FormState } from '@argus/bff';
import { useTranslations } from 'next-intl';
import { useActionState, useId } from 'react';
import type { AdCampaign, AdOptions } from '../../lib/ads';
import { AD_FORMAT_NAMES } from '../../lib/ads';
import {
  addCreativeAction,
  createCampaignAction,
  updateCampaignAction,
} from '../../server/actions/ads';
import {
  FormAlert,
  initial,
  SelectField,
  SubmitButton,
  TextareaField,
  TextField,
} from '../form-parts';

/** Onay kutusu grubu (yerler, diller); hata form durumundan. */
function CheckboxGroup({
  name,
  legend,
  hint,
  state,
  options,
  checked,
}: {
  readonly name: string;
  readonly legend: string;
  readonly hint?: string;
  readonly state: FormState<unknown>;
  readonly options: readonly { readonly value: string; readonly label: string }[];
  readonly checked: readonly string[];
}) {
  const error = state.fields?.[name];
  return (
    <fieldset className="flex flex-col gap-1.5" aria-invalid={error ? true : undefined}>
      <legend className="text-sm font-medium">{legend}</legend>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      <div className="flex flex-col gap-1">
        {options.map((option) => (
          <label key={option.value} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name={name}
              value={option.value}
              defaultChecked={checked.includes(option.value)}
              className="size-4 accent-primary"
            />
            {option.label}
          </label>
        ))}
      </div>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
    </fieldset>
  );
}

/**
 * Kampanya formu: yeni kampanya veya düzenleme. Yalnızca doğrudan satış yerleri listelenir;
 * reklam ağının yerleri (ör. ilan sayfası yan alan) burada seçilemez.
 */
export function CampaignForm({
  market,
  options,
  campaign,
}: {
  readonly market: string;
  readonly options: AdOptions;
  readonly campaign?: AdCampaign;
}) {
  const t = useTranslations('admin.ads');
  const tSlots = useTranslations('admin.ads.slots');
  const tFormats = useTranslations('admin.ads.formats');
  const tLanguage = useTranslations('common.language');
  const [state, action] = useActionState<FormState, FormData>(
    campaign
      ? updateCampaignAction.bind(null, market, campaign.id)
      : createCampaignAction.bind(null, market),
    IDLE,
  );
  const formatLabel = (format: keyof AdOptions['formats']) =>
    t('formatLabel', {
      name: tFormats(format),
      width: options.formats[format].width,
      height: options.formats[format].height,
    });
  return (
    <form
      action={action}
      className="flex flex-col gap-3"
      noValidate
      data-testid={campaign ? 'ad-campaign-edit' : 'ad-campaign-new'}
    >
      <FormAlert state={state} />
      <TextField
        name="name"
        label={t('form.name')}
        state={state}
        defaultValue={initial(state, 'name', campaign?.name)}
      />
      <TextField
        name="advertiser"
        label={t('form.advertiser')}
        state={state}
        defaultValue={initial(state, 'advertiser', campaign?.advertiser)}
      />
      <TextField
        name="payer"
        label={t('form.payer')}
        hint={t('form.payerHint')}
        state={state}
        defaultValue={initial(state, 'payer', campaign?.payer)}
      />
      <TextField
        name="contractRef"
        label={t('form.contractRef')}
        state={state}
        defaultValue={initial(state, 'contractRef', campaign?.contractRef)}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          name="startDay"
          type="date"
          label={t('form.startDay')}
          state={state}
          defaultValue={initial(state, 'startDay', campaign?.startDay)}
        />
        <TextField
          name="endDay"
          type="date"
          label={t('form.endDay')}
          state={state}
          defaultValue={initial(state, 'endDay', campaign?.endDay)}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          name="weight"
          inputMode="numeric"
          label={t('form.weight')}
          hint={t('form.weightHint')}
          state={state}
          defaultValue={initial(state, 'weight', campaign?.weight ?? 1)}
        />
        <TextField
          name="impressionCap"
          inputMode="numeric"
          label={t('form.impressionCap')}
          hint={t('form.impressionCapHint')}
          state={state}
          defaultValue={initial(state, 'impressionCap', campaign?.impressionCap)}
        />
      </div>
      <CheckboxGroup
        name="slots"
        legend={t('form.slots')}
        hint={t('form.slotsHint')}
        state={state}
        checked={campaign?.slots ?? []}
        options={options.slots.map(({ slot, desktop, mobile }) => ({
          value: slot,
          label: [
            tSlots(slot),
            formatLabel(desktop),
            mobile ? t('mobileFormat', { format: formatLabel(mobile) }) : null,
          ]
            .filter(Boolean)
            .join(' · '),
        }))}
      />
      <TextareaField
        name="categoryKeys"
        label={t('form.categoryKeys')}
        hint={t('form.categoryKeysHint')}
        state={state}
        rows={2}
        defaultValue={initial(state, 'categoryKeys', campaign?.categoryKeys.join(', '))}
      />
      <CheckboxGroup
        name="locales"
        legend={t('form.locales')}
        hint={t('form.localesHint')}
        state={state}
        checked={campaign?.locales ?? []}
        options={options.locales.map((locale) => ({
          value: locale,
          label: tLanguage(locale as 'tr' | 'bg' | 'en'),
        }))}
      />
      <div>
        <SubmitButton>{campaign ? t('form.save') : t('form.create')}</SubmitButton>
      </div>
    </form>
  );
}

/** Görsel ekleme: dosya sunucu üzerinden imzalı adrese yüklenir; API boyutu biçimle karşılaştırır. */
export function CreativeForm({
  market,
  campaignId,
  options,
}: {
  readonly market: string;
  readonly campaignId: string;
  readonly options: AdOptions;
}) {
  const t = useTranslations('admin.ads');
  const tFormats = useTranslations('admin.ads.formats');
  const tLanguage = useTranslations('common.language');
  const [state, action] = useActionState<FormState, FormData>(
    addCreativeAction.bind(null, market, campaignId),
    IDLE,
  );
  const fileError = state.fields?.file;
  const fileId = useId();
  return (
    <form action={action} className="flex flex-col gap-3" noValidate data-testid="ad-creative-add">
      <FormAlert state={state} />
      <SelectField
        name="format"
        label={t('creative.format')}
        state={state}
        defaultValue={initial(state, 'format', AD_FORMAT_NAMES[0])}
      >
        {AD_FORMAT_NAMES.map((format) => (
          <option key={format} value={format}>
            {t('formatLabel', {
              name: tFormats(format),
              width: options.formats[format].width,
              height: options.formats[format].height,
            })}
          </option>
        ))}
      </SelectField>
      <SelectField
        name="locale"
        label={t('creative.locale')}
        state={state}
        defaultValue={initial(state, 'locale')}
      >
        <option value="">{t('creative.localeAll')}</option>
        {options.locales.map((locale) => (
          <option key={locale} value={locale}>
            {tLanguage(locale as 'tr' | 'bg' | 'en')}
          </option>
        ))}
      </SelectField>
      <TextField
        name="alt"
        label={t('creative.alt')}
        hint={t('creative.altHint')}
        state={state}
        defaultValue={initial(state, 'alt')}
      />
      <TextField
        name="targetUrl"
        type="url"
        label={t('creative.targetUrl')}
        hint={t('creative.targetUrlHint')}
        state={state}
        defaultValue={initial(state, 'targetUrl')}
      />
      <div className="flex flex-col gap-1.5">
        <label htmlFor={fileId} className="text-sm font-medium">
          {t('creative.file')}
        </label>
        <input
          id={fileId}
          type="file"
          name="file"
          accept="image/jpeg,image/png,image/webp"
          className="text-sm"
          aria-invalid={fileError ? true : undefined}
          aria-describedby={fileError ? `${fileId}-hint ${fileId}-error` : `${fileId}-hint`}
        />
        <p id={`${fileId}-hint`} className="text-xs text-muted-foreground">
          {t('creative.fileHint')}
        </p>
        {fileError ? (
          <p id={`${fileId}-error`} className="text-sm text-danger">
            {fileError}
          </p>
        ) : null}
      </div>
      <div>
        <SubmitButton>{t('creative.add')}</SubmitButton>
      </div>
    </form>
  );
}
