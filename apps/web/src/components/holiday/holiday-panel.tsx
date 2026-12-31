'use client';

import { IDLE } from '@argus/bff';
import { Card, cn } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';
import { daysLeft, holidayPresets, type HolidayView } from '../../lib/holiday';
import { startHolidayAction, stopHolidayAction } from '../../server/actions/holiday';
import { FormAlert, SubmitButton, TextField } from '../form-parts';
import { HolidayScene } from './holiday-scene';

/**
 * Tatil modu (ADR-0136), İlanlarım sayfasında. Kapalıyken katlı durur; hazır süreler tarih alanını
 * doldurur, betiksiz de tarih yazılarak başlatılır.
 */
export function HolidayPanel({
  holiday,
  returnDate,
}: {
  readonly holiday: HolidayView;
  /** Biçimlenmiş dönüş günü; tatilde değilse null. */
  readonly returnDate: string | null;
}) {
  const t = useTranslations('web.holiday');
  const [started, start] = useActionState(startHolidayAction, IDLE);
  const [stopped, stop] = useActionState(stopHolidayAction, IDLE);
  const [day, setDay] = useState(holiday.returnDay ?? '');
  const openOrders =
    holiday.openOrders > 0 ? (
      <p className="text-sm font-semibold text-accent" data-testid="holiday-open-orders">
        {t('openOrders', { count: holiday.openOrders })}
      </p>
    ) : null;

  const form = (
    <form action={start} className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2" role="group" aria-label={t('presets')}>
        {holidayPresets(holiday.min, holiday.max).map((preset) => (
          <button
            key={preset.days}
            type="button"
            aria-pressed={day === preset.day}
            onClick={() => setDay(preset.day)}
            className={cn(
              'rounded-full border px-3 py-1.5 text-sm font-semibold transition-colors',
              day === preset.day
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border hover:border-primary',
            )}
            data-testid={`holiday-preset-${preset.days}`}
          >
            {t('days', { count: preset.days })}
          </button>
        ))}
      </div>
      <TextField
        name="day"
        type="date"
        label={t('day')}
        hint={t('dayHint')}
        state={started}
        value={day}
        onChange={(event) => setDay(event.target.value)}
        min={holiday.min}
        max={holiday.max}
        required
        className="max-w-xs"
      />
      <FormAlert state={started} />
      <SubmitButton size="sm" className="self-start" data-testid="holiday-start">
        {returnDate ? t('change') : t('start')}
      </SubmitButton>
    </form>
  );

  if (returnDate && holiday.returnDay) {
    return (
      <Card
        className="flex flex-col gap-4 border-primary/50 sm:flex-row"
        data-testid="holiday-active"
      >
        <HolidayScene className="size-24" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <h2 className="text-lg font-bold">{t('activeTitle')}</h2>
          <p className="text-sm">
            {t('activeText', {
              date: returnDate,
              count: daysLeft(holiday.returnDay, holiday.min),
            })}
          </p>
          {openOrders}
          <form action={stop}>
            <SubmitButton size="sm" data-testid="holiday-stop">
              {t('stop')}
            </SubmitButton>
          </form>
          <FormAlert state={stopped} />
          <details>
            <summary className="cursor-pointer text-sm font-medium">{t('changeTitle')}</summary>
            <div className="mt-3">{form}</div>
          </details>
        </div>
      </Card>
    );
  }
  return (
    <details className="group rounded-2xl border border-border" data-testid="holiday-panel">
      <summary className="flex cursor-pointer items-center gap-3 p-3">
        <HolidayScene className="size-12" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-semibold">{t('title')}</span>
          <span className="text-xs text-muted-foreground">{t('summary')}</span>
        </span>
        <span aria-hidden className="px-2 transition-transform group-open:rotate-180">
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor">
            <path d="m6 9 6 6 6-6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </summary>
      <div className="flex flex-col gap-3 border-t border-border p-4">
        <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-muted-foreground">
          <li>{t('effects.hidden', { count: holiday.listings })}</li>
          <li>{t('effects.digital')}</li>
          <li>{t('effects.favorites')}</li>
        </ul>
        {openOrders}
        <FormAlert state={stopped} />
        {form}
      </div>
    </details>
  );
}
