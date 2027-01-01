'use client';

import type { QuickQuestion } from '@argus/config';
import { formatNumber } from '@argus/i18n/client';
import type { Locale } from '@argus/types';
import { Button, cn } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { buyerQuestions, knownAnswer, type ChatFacts } from '../../lib/quick-chat';

/** Hazır soru ve yanıt düğmesi. */
export const QUICK_CHIP =
  'shrink-0 cursor-pointer rounded-full border border-border bg-card px-3 py-1.5 text-left text-xs font-medium transition duration-200 hover:border-primary hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:opacity-50 motion-reduce:transition-none sm:text-sm';

/**
 * Alıcının tek dokunuşluk soruları (ADR-0142). Yanıtı ilanda yazan soru satıcıya gitmeden orada
 * yanıtlanır; kişi isterse yine de sorar.
 */
export function QuickQuestions({
  facts,
  locale,
  disabled = false,
  onAsk,
}: {
  readonly facts: ChatFacts | null;
  readonly locale: Locale;
  readonly disabled?: boolean;
  readonly onAsk: (text: string) => void;
}) {
  const t = useTranslations('web.messages');
  const [open, setOpen] = useState<QuickQuestion | null>(null);
  const answer = open ? knownAnswer(open, facts) : null;
  const dues = facts?.dues
    ? [formatNumber(facts.dues.amount, locale), facts.dues.unit].filter(Boolean).join(' ')
    : '';
  const ask = (question: QuickQuestion) => {
    setOpen(null);
    onAsk(t(`quick.${question}`));
  };

  return (
    // Kayan şerit sayfayı genişletmez (`contain`): telefonda ekran dışına taşma olmaz.
    <div className="flex min-w-0 flex-col gap-2 contain-inline-size">
      <ul
        aria-label={t('quickQuestions')}
        className="flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0"
      >
        {buyerQuestions(facts).map((question) => {
          const known = knownAnswer(question, facts) !== null;
          return (
            <li key={question} className="shrink-0 sm:shrink">
              <button
                type="button"
                disabled={disabled}
                aria-expanded={known ? open === question : undefined}
                onClick={() =>
                  known ? setOpen(open === question ? null : question) : ask(question)
                }
                className={cn(QUICK_CHIP, open === question && 'border-trust bg-trust-muted')}
                data-testid="quick-reply"
                data-question={question}
              >
                {known ? (
                  <span
                    aria-hidden
                    className="mr-1.5 inline-block size-2 rounded-full bg-trust align-middle"
                  />
                ) : null}
                {t(`quick.${question}`)}
              </button>
            </li>
          );
        })}
      </ul>
      {open && answer ? (
        <div
          role="status"
          className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-trust-muted px-3 py-2 text-sm"
          data-testid="quick-known"
        >
          <p className="min-w-0 flex-1 basis-52">
            <strong className="text-trust">{t('knownTitle')}</strong>{' '}
            {answer === 'dues' ? t('known.dues', { dues }) : t(`known.${answer}`)}
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={disabled}
            onClick={() => ask(open)}
            data-testid="quick-ask-anyway"
          >
            {t('askAnyway')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
