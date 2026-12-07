'use client';

import { NEIGHBORHOOD_MAX, type Market } from '@argus/types';
import { Card, Field, fieldAria, Input, Select } from '@argus/ui';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { deepestPoint } from '../../lib/geo';
import type { PlaceView } from '../../lib/listing-api';
import { placeChildrenAction, updateListingAction } from '../../server/actions/listings';
import { StepFooter, useStepSave, type StepContext } from './step-nav';

// Harita kütüphanesi (~800 kB) yalnızca bu adımda ve tarayıcıda yüklenir.
const PlaceMap = dynamic(() => import('./place-map'), { ssr: false });

/** Yayın için en az ikinci düzey (ilçe / община) seçilmeli (API ile aynı kural). */
const MIN_LEVEL = 2;

/**
 * Konum: idari birimler kademeli seçilir (TR: il / ilçe; BG: област / община / населено място),
 * mahalle serbest metin. Haritada yalnızca yaklaşık alan gösterilir.
 */
export function LocationStep({
  context,
  market,
  levels,
  chain,
  neighborhood,
  mapStyleUrl,
}: {
  readonly context: StepContext;
  readonly market: Market;
  /** Her düzeyin seçenekleri: ilk düzey ve seçili zincirin alt düzeyleri. */
  readonly levels: readonly (readonly PlaceView[])[];
  readonly chain: readonly PlaceView[];
  readonly neighborhood: string | null;
  readonly mapStyleUrl: string | null;
}) {
  const t = useTranslations('web.wizard.location');
  const step = useStepSave(context);
  const [lists, setLists] = useState<readonly (readonly PlaceView[])[]>(levels);
  const [selected, setSelected] = useState<readonly string[]>(chain.map((p) => p.id));
  const [text, setText] = useState(neighborhood ?? '');
  const [error, setError] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);

  const chosen = selected
    .map((id, level) => lists[level]?.find((p) => p.id === id))
    .filter((p): p is PlaceView => p !== undefined);
  const point = deepestPoint(chosen);

  const choose = async (level: number, id: string) => {
    setError(undefined);
    const nextSelected = [...selected.slice(0, level), ...(id ? [id] : [])];
    setSelected(nextSelected);
    const kept = lists.slice(0, level + 1);
    if (!id) {
      setLists(kept);
      return;
    }
    setLoading(true);
    const children = await placeChildrenAction(id);
    setLoading(false);
    setLists(children.length > 0 ? [...kept, children] : kept);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const deepest = chosen.at(-1);
    if (!deepest || deepest.level < MIN_LEVEL) {
      setError(t('required'));
      return;
    }
    step.save(() =>
      updateListingAction(context.listingId, {
        placeId: deepest.id,
        neighborhood: text.trim() || null,
      }),
    );
  };

  const placeError = error ?? step.state.fields?.placeId;
  const neighborhoodError = step.state.fields?.neighborhood;
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
      <Card className="grid gap-4 sm:grid-cols-2">
        {lists.map((list, level) => {
          const id = `place-${level + 1}`;
          const levelError = level === lists.length - 1 ? placeError : undefined;
          return (
            <Field key={id} id={id} label={t(`levels.${market}.${level + 1}`)} error={levelError}>
              <Select
                {...fieldAria(id, levelError)}
                value={selected[level] ?? ''}
                disabled={loading}
                onChange={(event) => void choose(level, event.target.value)}
              >
                <option value="">{t('choose')}</option>
                {list.map((place) => (
                  <option key={place.id} value={place.id}>
                    {place.name}
                  </option>
                ))}
              </Select>
            </Field>
          );
        })}
        <Field
          id="neighborhood"
          label={t('neighborhood')}
          hint={t('neighborhoodHint')}
          error={neighborhoodError}
          className="sm:col-span-2"
        >
          <Input
            {...fieldAria('neighborhood', neighborhoodError, true)}
            value={text}
            maxLength={NEIGHBORHOOD_MAX}
            onChange={(event) => setText(event.target.value)}
          />
        </Field>
        {point && mapStyleUrl ? (
          <div className="flex flex-col gap-2 sm:col-span-2">
            <PlaceMap
              lat={point.lat}
              lng={point.lng}
              styleUrl={mapStyleUrl}
              label={t('mapLabel', { place: chosen.map((p) => p.name).join(', ') })}
            />
            <p className="text-xs text-muted-foreground">{t('approximate')}</p>
          </div>
        ) : null}
      </Card>
      <StepFooter context={context} pending={step.pending || loading} state={step.state} />
    </form>
  );
}
