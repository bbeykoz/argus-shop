'use client';

import type { FormState } from '@argus/bff';
import { IDLE } from '@argus/bff';
import { Alert, Button, cn, Field, fieldAria, Textarea } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import {
  DAY_PARTS,
  dayPart,
  PLANNER_PRESETS,
  presetTimes,
  type PlannerDay,
} from '../../lib/viewings';
import { saveViewingPlanAction } from '../../server/actions/viewings';
import { FormAlert } from '../form-parts';

/** Satıcı gezme saatlerini açar: gün şeridi, günün saatleri, hazır seçimler ve buluşma notu. */
export function ViewingPlanner({
  listingId,
  days,
  open,
  note,
  noteMax,
  maxSlots,
}: {
  readonly listingId: string;
  readonly days: readonly PlannerDay[];
  /** Şu an açık (alınmamış) saatler. */
  readonly open: readonly string[];
  readonly note: string;
  readonly noteMax: number;
  readonly maxSlots: number;
}) {
  const t = useTranslations('web.viewings');
  const [times, setTimes] = useState<ReadonlySet<string>>(() => new Set(open));
  const [text, setText] = useState(note);
  const [dayKey, setDayKey] = useState(
    () => days.find((day) => day.cells.some((cell) => cell.time !== null))?.key,
  );
  const [state, setState] = useState<FormState>(IDLE);
  const [pending, start] = useTransition();
  const day = days.find(({ key }) => key === dayKey);
  const change = (next: Iterable<string>) => {
    setTimes(new Set(next));
    setState(IDLE);
  };
  const toggle = (time: string) =>
    change(times.has(time) ? [...times].filter((other) => other !== time) : [...times, time]);
  const openOn = ({ cells }: PlannerDay) =>
    cells.filter((cell) => cell.booked || (cell.time !== null && times.has(cell.time))).length;
  const noteError = state.fields?.note;
  return (
    <div className="flex min-w-0 flex-col gap-5" data-testid="viewing-planner">
      <div role="group" aria-label={t('presets.title')} className="flex flex-wrap gap-2">
        {PLANNER_PRESETS.map((preset) => (
          <Button
            key={preset}
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => change([...times, ...presetTimes(preset, days)].slice(0, maxSlots))}
            data-testid={`viewing-preset-${preset}`}
          >
            {t(`presets.${preset}`)}
          </Button>
        ))}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={times.size === 0}
          onClick={() => change([])}
        >
          {t('presets.clear')}
        </Button>
      </div>

      <div
        role="group"
        aria-label={t('day')}
        className="flex gap-2 overflow-x-auto pb-2 [scrollbar-width:thin]"
      >
        {days.map((option) => {
          const active = option.key === dayKey;
          const count = openOn(option);
          return (
            <button
              key={option.key}
              type="button"
              aria-pressed={active}
              aria-label={t('dayCount', { day: option.full, count })}
              onClick={() => setDayKey(option.key)}
              className={cn(
                'flex w-16 shrink-0 flex-col items-center overflow-hidden rounded-xl border bg-card-solid pb-1.5 text-center',
                active ? 'border-primary ring-2 ring-primary' : 'border-border',
              )}
              data-testid="viewing-planner-day"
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
              <span
                aria-hidden
                className={cn(
                  'mt-1 min-w-6 rounded-full px-1.5 text-[11px] font-bold tabular-nums',
                  count > 0 ? 'bg-trust text-trust-foreground' : 'text-muted-foreground',
                )}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {day ? (
        <div className="flex flex-col gap-4">
          <h2 className="font-bold">{day.full}</h2>
          {DAY_PARTS.map((part) => {
            const cells = day.cells.filter((cell) => dayPart(cell.hour) === part);
            return cells.length > 0 ? (
              <div key={part} className="flex flex-col gap-2">
                <h3 className="text-xs font-semibold text-muted-foreground">
                  {t(`parts.${part}`)}
                </h3>
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-8">
                  {cells.map(({ hour, time, booked }) => {
                    const selected = time !== null && times.has(time);
                    return (
                      <button
                        key={hour}
                        type="button"
                        disabled={booked || time === null}
                        aria-pressed={selected}
                        onClick={() => time && toggle(time)}
                        className={cn(
                          'flex flex-col items-center rounded-lg border py-2 text-sm font-semibold tabular-nums transition-colors',
                          booked
                            ? 'border-info bg-info text-info-foreground'
                            : selected
                              ? 'border-trust bg-trust text-trust-foreground'
                              : time === null
                                ? 'border-dashed border-border text-muted-foreground'
                                : 'border-border bg-card-solid hover:border-trust',
                        )}
                        data-testid="viewing-cell"
                        data-hour={hour}
                      >
                        {hour}
                        {booked ? <span className="text-[11px]">{t('taken')}</span> : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null;
          })}
        </div>
      ) : null}

      <Field id="viewing-note" label={t('noteLabel')} hint={t('noteHint')} error={noteError}>
        <Textarea
          rows={3}
          maxLength={noteMax}
          value={text}
          onChange={(event) => setText(event.target.value)}
          {...fieldAria('viewing-note', noteError, t('noteHint'))}
          data-testid="viewing-note"
        />
      </Field>
      <FormAlert state={state} />
      {state.status === 'success' ? (
        <Alert tone="success" data-testid="viewing-saved">
          {t('saved', { count: times.size })}
        </Alert>
      ) : null}
      <Button
        type="button"
        className="self-start"
        disabled={pending || times.size > maxSlots}
        onClick={() =>
          start(async () =>
            setState(await saveViewingPlanAction(listingId, { times: [...times], note: text })),
          )
        }
        data-testid="viewing-save"
      >
        {t('save', { count: times.size })}
      </Button>
    </div>
  );
}
