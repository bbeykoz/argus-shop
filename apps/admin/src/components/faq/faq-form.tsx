'use client';

import { IDLE, type FormState } from '@argus/bff';
import { FAQ_TOPICS, FAQ_VALUES, fillFaq, type FaqValue } from '@argus/config';
import type { Locale } from '@argus/types';
import { Badge, Button, Card, Field, fieldAria, Input, Textarea } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState, useId, useState } from 'react';
import type { FaqAdminItem, FaqAdminView, FaqText } from '../../lib/faq';
import { saveFaqAction } from '../../server/actions/faq';
import { FormAlert, SelectField, SubmitButton } from '../form-parts';

interface Draft extends FaqText {
  /** Hazır soruda: bu dilde sitenin metni yerine bu metin. */
  readonly own: boolean;
}

/**
 * Soru formu (ADR-0153). Her dil ayrı kutudur ve altında sitedeki görünüşü durur. Canlı değerler
 * (komisyon, süre) düğmeyle yerleştirilir; metinde `{ad}` olarak saklanır. Alanlar denetimli:
 * hatalı gönderimden sonra form sıfırlanmaz.
 */
export function FaqForm({
  segment,
  view,
  item,
}: {
  readonly segment: string;
  readonly view: Pick<FaqAdminView, 'locales' | 'defaultLocale' | 'values'>;
  readonly item: FaqAdminItem | null;
}) {
  const t = useTranslations('admin.faq');
  const tTopic = useTranslations('info.faq.groups');
  const tLanguage = useTranslations('common.language');
  const id = useId();
  const builtIn = item?.builtIn ?? false;
  const [topic, setTopic] = useState<string>(item?.topic ?? FAQ_TOPICS[0]);
  const [hidden, setHidden] = useState(item?.hidden ?? false);
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() =>
    Object.fromEntries(
      view.locales.map((locale) => {
        const text = item?.texts[locale] ?? item?.site?.[locale];
        const required = !builtIn && locale === view.defaultLocale;
        return [
          locale,
          {
            own: required || Boolean(item?.texts[locale]),
            question: text?.question ?? '',
            answer: text?.answer ?? '',
          },
        ];
      }),
    ),
  );
  const [state, action] = useActionState<FormState, FormData>(
    saveFaqAction.bind(null, segment, item?.ref ?? null, view.locales),
    IDLE,
  );

  const update = (locale: Locale, patch: Partial<Draft>) =>
    setDrafts((all) => ({ ...all, [locale]: { ...all[locale]!, ...patch } }));
  const fieldId = (name: string, locale: Locale) => `${id}-${name}-${locale}`;
  /** Değeri yanıtta imlecin olduğu yere koyar. */
  const insert = (locale: Locale, value: FaqValue) => {
    const field = document.getElementById(fieldId('answer', locale)) as HTMLTextAreaElement | null;
    const { answer } = drafts[locale]!;
    const start = field?.selectionStart ?? answer.length;
    const end = field?.selectionEnd ?? start;
    update(locale, { answer: `${answer.slice(0, start)}{${value}}${answer.slice(end)}` });
    field?.focus();
  };

  return (
    <form action={action} className="flex flex-col gap-4" data-testid="faq-form">
      <FormAlert state={state} />
      <Card className="flex flex-col gap-3 p-4">
        <SelectField
          name="topic"
          label={t('fields.topic')}
          state={state}
          value={topic}
          onChange={(event) => setTopic(event.target.value)}
          className="max-w-xs"
        >
          {FAQ_TOPICS.map((key) => (
            <option key={key} value={key}>
              {tTopic(key)}
            </option>
          ))}
        </SelectField>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="hidden"
            checked={hidden}
            onChange={(event) => setHidden(event.target.checked)}
            className="size-4 accent-primary"
          />
          {t('fields.hidden')}
        </label>
      </Card>
      {view.locales.map((locale) => {
        const draft = drafts[locale]!;
        const required = !builtIn && locale === view.defaultLocale;
        const error = (name: string) => state.fields?.[`${name}.${locale}`];
        const values = view.values[locale];
        const shown = draft.own ? draft : item?.site?.[locale];
        return (
          <Card key={locale} className="flex flex-col gap-3 p-4" data-testid={`faq-text-${locale}`}>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-semibold">{tLanguage(locale)}</h2>
              {locale === view.defaultLocale ? (
                <Badge tone="accent">{t('defaultLocale')}</Badge>
              ) : null}
              {required ? (
                <input type="hidden" name={`own.${locale}`} value="on" />
              ) : (
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    name={`own.${locale}`}
                    checked={draft.own}
                    onChange={(event) => update(locale, { own: event.target.checked })}
                    className="size-4 accent-primary"
                  />
                  {t('own')}
                </label>
              )}
            </div>
            {draft.own ? (
              <>
                <Field
                  id={fieldId('question', locale)}
                  label={t('fields.question')}
                  error={error('question')}
                >
                  <Input
                    name={`question.${locale}`}
                    value={draft.question}
                    onChange={(event) => update(locale, { question: event.target.value })}
                    maxLength={200}
                    {...fieldAria(fieldId('question', locale), error('question'))}
                  />
                </Field>
                <Field
                  id={fieldId('answer', locale)}
                  label={t('fields.answer')}
                  error={error('answer')}
                >
                  <Textarea
                    name={`answer.${locale}`}
                    value={draft.answer}
                    onChange={(event) => update(locale, { answer: event.target.value })}
                    maxLength={2000}
                    rows={5}
                    {...fieldAria(fieldId('answer', locale), error('answer'))}
                  />
                </Field>
                <div
                  role="group"
                  aria-label={t('valuesLabel')}
                  className="flex flex-wrap items-center gap-2"
                >
                  <span className="text-sm font-medium">{t('valuesLabel')}</span>
                  {FAQ_VALUES.map((value) => (
                    <Button
                      key={value}
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => insert(locale, value)}
                      data-testid={`faq-value-${value}`}
                    >
                      {t(`values.${value}`, { value: values[value] })}
                    </Button>
                  ))}
                  <p className="basis-full text-xs text-muted-foreground">{t('valuesHint')}</p>
                </div>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                {builtIn
                  ? t('siteText')
                  : t('fallback', { language: tLanguage(view.defaultLocale) })}
              </p>
            )}
            {shown && (shown.question || shown.answer) ? (
              <div
                className="flex flex-col gap-1 rounded-xl border border-border bg-muted p-4"
                lang={locale}
                data-testid={`faq-preview-${locale}`}
              >
                <span className="text-xs text-muted-foreground">{t('preview')}</span>
                <p className="font-semibold">{fillFaq(shown.question, values)}</p>
                <p className="leading-relaxed whitespace-pre-line">
                  {fillFaq(shown.answer, values)}
                </p>
              </div>
            ) : null}
          </Card>
        );
      })}
      <div>
        <SubmitButton>{t('save')}</SubmitButton>
      </div>
    </form>
  );
}
