'use client';

import type { Market } from '@argus/types';
import { Field, Select } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { PlaceView } from '../../lib/listing-api';
import { placeChildrenAction } from '../../server/actions/listings';

/** İlan için en az ikinci düzey (ilçe / община) gerekir (API ile aynı kural). */
const MIN_LEVEL = 2;

/** Ürünlerin gönderildiği yer: kademeli seçim; yeterli düzeye inince kimliği bildirilir. */
export function PlaceFields({
  market,
  regions,
  onChange,
}: {
  readonly market: Market;
  readonly regions: readonly PlaceView[];
  readonly onChange: (placeId: string | null) => void;
}) {
  const t = useTranslations('web.wizard.location');
  const [lists, setLists] = useState<readonly (readonly PlaceView[])[]>([regions]);
  const [selected, setSelected] = useState<readonly string[]>([]);
  const [loading, setLoading] = useState(false);

  const choose = async (level: number, id: string) => {
    const next = [...selected.slice(0, level), ...(id ? [id] : [])];
    setSelected(next);
    const deepest = next.length;
    const place = lists[deepest - 1]?.find((p) => p.id === next[deepest - 1]);
    onChange(place && place.level >= MIN_LEVEL ? place.id : null);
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

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {lists.map((list, level) => {
        const id = `bulk-place-${level + 1}`;
        return (
          <Field key={id} id={id} label={t(`levels.${market}.${level + 1}`)}>
            <Select
              id={id}
              value={selected[level] ?? ''}
              disabled={loading}
              onChange={(event) => void choose(level, event.target.value)}
              data-testid={id}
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
    </div>
  );
}
