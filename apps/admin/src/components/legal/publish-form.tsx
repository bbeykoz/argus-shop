'use client';

import { IDLE, type FormState } from '@argus/bff';
import type { Locale } from '@argus/types';
import { Badge, Button, Card, Field, fieldAria, Input, Markdown, Textarea } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState, useId, useState } from 'react';
import type { LegalText } from '../../lib/legal';
import { publishLegalAction, type LegalPublishTarget } from '../../server/actions/legal';
import { FormAlert, SubmitButton } from '../form-parts';

interface Draft {
  readonly include: boolean;
  readonly title: string;
  readonly body: string;
  readonly changeSummary: string;
}

/**
 * Yeni yasal metin sürümü (ADR-0066). Alanlar güncel metinle dolu gelir; görevli değiştirir,
 * önizler ve yayımlar. Alanlar denetimli: gönderimden sonra form sıfırlanmaz. Varsayılan dil
 * zorunlu; diğer diller işaretlenirse gönderilir, işaretsiz dilde varsayılan dil gösterilir.
 */
export function LegalPublishForm({
  segment,
  target,
  texts,
}: {
  readonly segment: string;
  readonly target: LegalPublishTarget;
  readonly texts: readonly LegalText[];
}) {
  const t = useTranslations('admin.legal');
  const tLanguage = useTranslations('common.language');
  const id = useId();
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() =>
    Object.fromEntries(
      target.locales.map((locale) => {
        const text = texts.find((item) => item.locale === locale);
        return [
          locale,
          {
            include: locale === target.defaultLocale || Boolean(text),
            title: text?.title ?? '',
            body: text?.body ?? '',
            changeSummary: '',
          },
        ];
      }),
    ),
  );
  const [reconsent, setReconsent] = useState(false);
  const [preview, setPreview] = useState(false);
  const [state, action] = useActionState<FormState<{ version: string }>, FormData>(
    publishLegalAction.bind(null, segment, target),
    IDLE,
  );

  const update = (locale: Locale, patch: Partial<Draft>) =>
    setDrafts((all) => ({ ...all, [locale]: { ...all[locale]!, ...patch } }));
  const fieldId = (name: string, locale: Locale) => `${id}-${name}-${locale}`;

  return (
    <form action={action} className="flex flex-col gap-4" data-testid="legal-publish">
      <FormAlert state={state} />
      {target.locales.map((locale) => {
        const draft = drafts[locale]!;
        const isDefault = locale === target.defaultLocale;
        const error = (name: string) => state.fields?.[`${name}.${locale}`];
        return (
          <Card
            key={locale}
            className="flex flex-col gap-3 p-4"
            data-testid={`legal-text-${locale}`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold">{tLanguage(locale)}</h3>
              {isDefault ? <Badge tone="accent">{t('defaultLocale')}</Badge> : null}
              {isDefault ? (
                <input type="hidden" name={`include.${locale}`} value="on" />
              ) : (
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    name={`include.${locale}`}
                    checked={draft.include}
                    onChange={(event) => update(locale, { include: event.target.checked })}
                    className="size-4 accent-primary"
                  />
                  {t('include')}
                </label>
              )}
            </div>
            {draft.include ? (
              <>
                <Field
                  id={fieldId('title', locale)}
                  label={t('fields.title')}
                  error={error('title')}
                >
                  <Input
                    name={`title.${locale}`}
                    value={draft.title}
                    onChange={(event) => update(locale, { title: event.target.value })}
                    maxLength={200}
                    {...fieldAria(fieldId('title', locale), error('title'))}
                  />
                </Field>
                <Field
                  id={fieldId('body', locale)}
                  label={t('fields.body')}
                  hint={t('bodyHint')}
                  error={error('body')}
                >
                  <Textarea
                    name={`body.${locale}`}
                    value={draft.body}
                    onChange={(event) => update(locale, { body: event.target.value })}
                    rows={16}
                    className="font-mono text-xs"
                    {...fieldAria(fieldId('body', locale), error('body'), t('bodyHint'))}
                  />
                </Field>
                <Field
                  id={fieldId('changeSummary', locale)}
                  label={t('fields.changeSummary')}
                  hint={t('changeSummaryHint')}
                  error={error('changeSummary')}
                >
                  <Input
                    name={`changeSummary.${locale}`}
                    value={draft.changeSummary}
                    onChange={(event) => update(locale, { changeSummary: event.target.value })}
                    maxLength={500}
                    {...fieldAria(
                      fieldId('changeSummary', locale),
                      error('changeSummary'),
                      t('changeSummaryHint'),
                    )}
                  />
                </Field>
                {preview ? (
                  <div
                    className="rounded-md border border-border p-4"
                    lang={locale}
                    data-testid={`legal-preview-${locale}`}
                  >
                    <h4 className="mb-2 text-lg font-bold">{draft.title}</h4>
                    <Markdown source={draft.body} />
                  </div>
                ) : null}
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                {t('excluded', { language: tLanguage(target.defaultLocale) })}
              </p>
            )}
          </Card>
        );
      })}
      {target.reconsentAllowed ? (
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            name="requiresReconsent"
            checked={reconsent}
            onChange={(event) => setReconsent(event.target.checked)}
            className="mt-0.5 size-4 accent-primary"
          />
          <span>
            <span className="font-medium">{t('fields.requiresReconsent')}</span>
            <span className="block text-muted-foreground">{t('reconsentHint')}</span>
          </span>
        </label>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <Button type="button" variant="outline" onClick={() => setPreview((on) => !on)}>
          {preview ? t('hidePreview') : t('preview')}
        </Button>
        <SubmitButton>{t('publish')}</SubmitButton>
      </div>
      <p className="text-sm text-muted-foreground">{t('immutable')}</p>
    </form>
  );
}
