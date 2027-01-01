'use client';

import type { FormState } from '@argus/bff';
import { IDLE } from '@argus/bff';
import { buttonVariants, cn } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';
import type { PickerDay } from '../../lib/viewings';
import { bookViewingAction } from '../../server/actions/viewings';
import { FormAlert, SubmitButton } from '../form-parts';

/** İlan sayfasında gezme randevusu: gün, sonra saat, tek düğme (ADR-0149). */
export function ViewingPicker({
  days,
  loginHref,
}: {
  readonly days: readonly PickerDay[];
  readonly loginHref?: string | undefined;
}) {
  const t = useTranslations('web.viewings');
  const [state, action] = useActionState(bookViewingAction, IDLE as FormState);
  const [dayKey, setDayKey] = useState(days[0]?.key);
  const [slot, setSlot] = useState('');
  const day = days.find((candidate) => candidate.key === dayKey) ?? days[0];
  const count = days.reduce((total, { slots }) => total + slots.length, 0);
  const chosen = day?.slots.find(({ id }) => id === slot);
  if (!day) return null;
  return (
    <section
      aria-labelledby="viewing-title"
      className="flex min-w-0 flex-col gap-3 rounded-2xl border border-border bg-muted/40 p-4"
      data-testid="viewing-picker"
    >
      <div className="flex flex-col gap-0.5">
        <h2 id="viewing-title" className="text-base font-bold">
          {t('title')}
        </h2>
        <p className="text-xs text-muted-foreground">{t('open', { count })}</p>
      </div>
      <div
        role="group"
        aria-label={t('day')}
        className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:thin]"
      >
        {days.map((option) => {
          const active = option.key === day.key;
          return (
            <button
              key={option.key}
              type="button"
              aria-pressed={active}
              aria-label={option.full}
              onClick={() => {
                setDayKey(option.key);
                setSlot('');
              }}
              className={cn(
                'flex w-14 shrink-0 flex-col items-center overflow-hidden rounded-xl border bg-card-solid pb-1.5 text-center transition-transform hover:-translate-y-0.5 motion-reduce:transform-none',
                active ? 'border-primary ring-2 ring-primary' : 'border-border',
              )}
              data-testid="viewing-day"
            >
              <span
                className={cn(
                  'w-full py-0.5 text-[11px] font-semibold',
                  active ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground',
                )}
              >
                {option.weekday}
              </span>
              <span className="text-xl leading-tight font-black tabular-nums">{option.number}</span>
              <span className="text-[11px] text-muted-foreground">{option.month}</span>
            </button>
          );
        })}
      </div>
      <div role="group" aria-label={t('hour')} className="grid grid-cols-4 gap-2">
        {day.slots.map(({ id, hour }) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === slot}
            onClick={() => setSlot(id)}
            className={cn(
              'rounded-lg border py-2 text-sm font-semibold tabular-nums transition-colors',
              id === slot
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-card-solid hover:border-primary',
            )}
            data-testid="viewing-hour"
          >
            {hour}
          </button>
        ))}
      </div>
      <FormAlert state={state} />
      {loginHref ? (
        <a href={loginHref} className={buttonVariants()} data-testid="viewing-login">
          {t('login')}
        </a>
      ) : (
        <form action={action} className="flex flex-col">
          <input type="hidden" name="slot" value={slot} />
          <SubmitButton
            disabled={!chosen}
            className="h-auto min-h-10 py-2 text-balance"
            data-testid="viewing-book"
          >
            {chosen ? t('book', { day: day.full, hour: chosen.hour }) : t('choose')}
          </SubmitButton>
        </form>
      )}
      <p className="text-xs text-muted-foreground">{t('safety')}</p>
    </section>
  );
}
