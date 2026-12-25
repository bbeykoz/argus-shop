'use client';

import type { PropertyTabId } from '@argus/config';
import { formatCount } from '@argus/i18n/client';
import type { Currency, Locale, Market } from '@argus/types';
import { Button, cn, Field, Input, Select } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import type { PlaceView } from '../../lib/listing-api';
import {
  carryOver,
  dealOf,
  panelSearch,
  type PanelField,
  type PanelTab,
  type PanelValues,
} from '../../lib/property-panel';
import { apiQuery } from '../../lib/search-url';
import { placeChildrenAction } from '../../server/actions/listings';
import { PropertyScene } from './scene';

const COUNT_DELAY_MS = 250;
const EMPTY: PanelValues = {
  deal: '',
  province: '',
  district: '',
  neighborhood: '',
  min: '',
  max: '',
  attributes: {},
};

/**
 * Emlak arama paneli (giydirme b4, ADR-0105): sekmeye göre değişen sahne ve form. Düz GET formu
 * arama adresine gider; orası kategorinin kendi, paylaşılabilir adresine yönlendirir. Betiksiz de
 * çalışır: sekmeler bağlantıdır, yalnızca ilçe listesi ve canlı sayı eksik kalır.
 */
export function PropertyPanel({
  tabs,
  initialTab,
  tabHrefs,
  action,
  provinces,
  market,
  currency,
  symbol,
  locale,
}: {
  readonly tabs: readonly PanelTab[];
  readonly initialTab: PropertyTabId;
  readonly tabHrefs: Readonly<Partial<Record<PropertyTabId, string>>>;
  /** Arama sayfasının adresi. */
  readonly action: string;
  readonly provinces: readonly PlaceView[];
  readonly market: Market;
  readonly currency: Currency;
  readonly symbol: string;
  readonly locale: Locale;
}) {
  const t = useTranslations('web.search.property');
  const tFinder = useTranslations('web.search.finder');
  const tLevel = useTranslations('web.wizard.location.levels');
  const [current, setCurrent] = useState(initialTab);
  const tab = tabs.find((item) => item.id === current) ?? tabs[0]!;
  const [values, setValues] = useState<PanelValues>(() => ({
    ...EMPTY,
    deal: tab.deals[0]!.kind,
  }));
  // Açılmış sahneler sayfada kalır: geçiş yumuşak olur, geri dönünce yeniden çizilmez.
  const [seen, setSeen] = useState<readonly PropertyTabId[]>([tab.id]);
  const districts = useDistricts(values.province);
  const tabList = useRef<HTMLUListElement>(null);

  // Dar ekranda sekmeler yana kayar; seçili sekme görünür başlar.
  useEffect(() => {
    const list = tabList.current;
    const active = list?.querySelector('[aria-current]')?.parentElement;
    if (list && active) list.scrollLeft = active.offsetLeft - list.offsetLeft - 24;
  }, [current]);

  const update = (changes: Partial<PanelValues>) => setValues((now) => ({ ...now, ...changes }));
  const setAttribute = (key: string, value: string) =>
    setValues((now) => ({ ...now, attributes: { ...now.attributes, [key]: value } }));

  function show(next: PanelTab) {
    setCurrent(next.id);
    setSeen((known) => (known.includes(next.id) ? known : [...known, next.id]));
    setValues((now) => carryOver(now, next));
  }

  // Adres başka sekmeyle gelirse (geri tuşu, bağlantı) o açılır. Kişinin kendi seçtiği sekme
  // sayfa yenilenince aynı değerle gelir; yazdıkları silinmez.
  const [requested, setRequested] = useState(initialTab);
  if (initialTab !== requested) {
    setRequested(initialTab);
    const next = tabs.find((item) => item.id === initialTab);
    if (next && next.id !== tab.id) show(next);
  }

  function choose(event: MouseEvent, next: PanelTab) {
    // Yeni sekmede açma gibi hareketler bağlantı olarak kalır.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    show(next);
    window.history.replaceState(null, '', tabHrefs[next.id]);
  }

  const query = useMemo(() => {
    const params = apiQuery(panelSearch(tab, values, { currency, locale }), 1);
    params.delete('size');
    return params.toString();
  }, [tab, values, currency, locale]);
  const count = useCount(query, locale);

  const deal = dealOf(tab, values.deal);
  const floors = Number(values.attributes['floorCount.min']) || null;
  const fieldProps = { values: values.attributes, onChange: setAttribute };
  return (
    <section
      aria-labelledby="property-title"
      className="relative isolate flex flex-col overflow-hidden rounded-2xl border border-border"
      data-testid="property-panel"
    >
      <div className="absolute inset-x-0 top-0 -z-10 h-full">
        {seen.map((scene) => (
          <div
            key={scene}
            className={cn(
              'property-scene absolute inset-0 overflow-hidden',
              scene !== tab.id && 'opacity-0',
            )}
          >
            <PropertyScene scene={scene} floors={floors} />
          </div>
        ))}
        <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-black/25" />
      </div>
      <header className="flex items-start justify-between gap-4 p-5 pb-32 sm:p-7 sm:pb-44">
        <div className="text-white [text-shadow:0_1px_12px_rgb(0_0_0/0.65)]">
          <h2 id="property-title" className="text-2xl font-extrabold tracking-tight sm:text-3xl">
            {t('title')}
          </h2>
          <p className="mt-1 text-sm font-medium">{t('lead')}</p>
        </div>
        {/* Tabela: işlem değişince sallanır. Aynı bilgi formdaki seçicidedir. */}
        <div
          key={deal.name}
          aria-hidden
          className="property-sign relative mt-2 hidden shrink-0 rounded-md border-2 border-white bg-danger px-4 py-2 text-lg font-black uppercase tracking-wide text-danger-foreground shadow-lg before:absolute before:-top-6 before:left-4 before:h-6 before:w-0.5 before:bg-white after:absolute after:-top-6 after:right-4 after:h-6 after:w-0.5 after:bg-white sm:block"
        >
          {deal.name}
        </div>
      </header>
      <div className="px-3 pb-3 sm:px-7 sm:pb-7">
        <nav aria-label={t('kinds')}>
          <ul ref={tabList} className="flex gap-1 overflow-x-auto [scrollbar-width:none]">
            {tabs.map((item) => (
              <li key={item.id}>
                <a
                  href={tabHrefs[item.id]}
                  aria-current={item.id === tab.id ? 'page' : undefined}
                  onClick={(event) => choose(event, item)}
                  className={cn(
                    'flex items-center gap-2 whitespace-nowrap rounded-t-xl px-4 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none',
                    item.id === tab.id
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-card-solid/80 text-foreground backdrop-blur hover:bg-card-solid',
                  )}
                  data-testid={`property-tab-${item.id}`}
                >
                  <TabIcon id={item.id} />
                  {item.name}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <form
          method="get"
          action={action}
          className="flex flex-col gap-4 rounded-b-2xl rounded-tr-2xl border-t-4 border-primary bg-card-solid/90 p-4 backdrop-blur-md sm:p-5"
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field id="property-deal" label={t('deal')}>
              <Select
                id="property-deal"
                name="category"
                value={deal.id}
                onChange={(event) =>
                  update({ deal: tab.deals.find((d) => d.id === event.target.value)!.kind })
                }
              >
                {tab.deals.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field id="property-province" label={tLevel(`${market}.1`)}>
              <Select
                id="property-province"
                name="place"
                value={values.province}
                onChange={(event) => update({ province: event.target.value, district: '' })}
              >
                <option value="">{t('any')}</option>
                {provinces.map((place) => (
                  <option key={place.id} value={place.id}>
                    {place.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field id="property-district" label={tLevel(`${market}.2`)}>
              <Select
                id="property-district"
                name="district"
                value={values.district}
                disabled={districts.length === 0}
                onChange={(event) => update({ district: event.target.value })}
              >
                <option value="">{t('any')}</option>
                {districts.map((place) => (
                  <option key={place.id} value={place.id}>
                    {place.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field id="property-neighborhood" label={t('neighborhood')}>
              <Input
                id="property-neighborhood"
                name="q"
                maxLength={100}
                value={values.neighborhood}
                onChange={(event) => update({ neighborhood: event.target.value })}
              />
            </Field>
            <Pair
              legend={t('price', { symbol })}
              inputs={(['min', 'max'] as const).map((side) => ({
                id: `property-${side}`,
                name: side,
                label: t(side === 'min' ? 'from' : 'to', { name: t('price', { symbol }) }),
                placeholder: t(side),
                value: values[side],
                onChange: (value: string) => update({ [side]: value }),
              }))}
            />
            {tab.fields.map((field) => (
              <PanelInput key={`${tab.id}:${field.key}`} field={field} {...fieldProps} />
            ))}
          </div>
          {tab.more.length > 0 ? (
            <details className="group">
              <summary className="w-fit cursor-pointer rounded text-sm font-semibold text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {t('more')}
              </summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {tab.more.map((field) => (
                  <PanelInput key={`${tab.id}:${field.key}`} field={field} {...fieldProps} />
                ))}
              </div>
            </details>
          ) : null}
          <div className="flex flex-wrap items-center justify-end gap-3">
            <p
              aria-live="polite"
              className="mr-auto text-sm text-muted-foreground"
              data-testid="property-count"
            >
              {count ? (
                <>
                  <span className="text-lg font-extrabold tabular-nums text-foreground">
                    {formatCount(count.value, locale)}
                    {count.exact ? '' : '+'}
                  </span>{' '}
                  {tFinder('listings', { count: count.value })}
                </>
              ) : null}
            </p>
            {/* Kodda önce: Enter tuşu formun ilk gönder düğmesini çalıştırır. */}
            <Button
              type="submit"
              className="order-2 max-sm:flex-1 sm:px-10"
              data-testid="property-submit"
            >
              {t('search')}
            </Button>
            <Button
              type="submit"
              name="view"
              value="map"
              variant="outline"
              className="order-1 max-sm:flex-1"
              data-testid="property-map"
            >
              {t('map')}
            </Button>
          </div>
        </form>
      </div>
    </section>
  );
}

function PanelInput({
  field,
  values,
  onChange,
}: {
  readonly field: PanelField;
  readonly values: Readonly<Record<string, string>>;
  readonly onChange: (key: string, value: string) => void;
}) {
  const t = useTranslations('web.search.property');
  const tSearch = useTranslations('web.search');
  const id = `property-${field.key}`;
  if (field.type === 'NUMBER') {
    const legend = field.unit ? `${field.name} (${field.unit})` : field.name;
    return (
      <Pair
        legend={legend}
        inputs={(['min', 'max'] as const).map((side) => ({
          id: `${id}-${side}`,
          name: `a.${field.key}.${side}`,
          label: t(side === 'min' ? 'from' : 'to', { name: legend }),
          placeholder: t(side),
          value: values[`${field.key}.${side}`] ?? '',
          onChange: (value: string) => onChange(`${field.key}.${side}`, value),
          range: { min: field.min ?? undefined, max: field.max ?? undefined },
        }))}
      />
    );
  }
  const options =
    field.type === 'BOOLEAN'
      ? [
          { value: 'true', label: tSearch('yes') },
          { value: 'false', label: tSearch('no') },
        ]
      : field.options;
  return (
    <Field id={id} label={field.name}>
      <Select
        id={id}
        name={`a.${field.key}`}
        value={values[field.key] ?? ''}
        onChange={(event) => onChange(field.key, event.target.value)}
      >
        <option value="">{t('any')}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
    </Field>
  );
}

interface PairInput {
  readonly id: string;
  readonly name: string;
  readonly label: string;
  readonly placeholder: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  /** Verilirse sayı alanı; fiyat yerel yazımla metin olarak girilir. */
  readonly range?: { readonly min: number | undefined; readonly max: number | undefined };
}

/** En az ve en çok kutusu, ortak başlıkla. */
function Pair({
  legend,
  inputs,
}: {
  readonly legend: string;
  readonly inputs: readonly PairInput[];
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-sm font-medium">{legend}</legend>
      <div className="grid grid-cols-2 gap-2">
        {inputs.map((input) => (
          <Input
            key={input.name}
            id={input.id}
            name={input.name}
            aria-label={input.label}
            placeholder={input.placeholder}
            value={input.value}
            inputMode="numeric"
            onChange={(event) => input.onChange(event.target.value)}
            type={input.range ? 'number' : 'text'}
            min={input.range?.min}
            max={input.range?.max}
          />
        ))}
      </div>
    </fieldset>
  );
}

/** Seçilen ilin ilçeleri; il değişince geç gelen eski yanıt yok sayılır. */
function useDistricts(province: string): readonly PlaceView[] {
  const [lists, setLists] = useState<Readonly<Record<string, readonly PlaceView[]>>>({});
  const asked = useRef(new Set<string>());
  useEffect(() => {
    if (!province || asked.current.has(province)) return;
    asked.current.add(province);
    placeChildrenAction(province)
      .catch(() => [])
      .then((places) => {
        // Liste gelmezse (boş) il düzeyinde aranır; yeniden seçince bir daha istenir.
        if (places.length === 0) asked.current.delete(province);
        else setLists((known) => ({ ...known, [province]: places }));
      });
  }, [province]);
  return lists[province] ?? [];
}

/** Formdaki seçime uyan ilan sayısı; gelmezse gösterilmez, form çalışmaya devam eder. */
function useCount(query: string, locale: Locale) {
  const [count, setCount] = useState<{ readonly value: number; readonly exact: boolean } | null>(
    null,
  );
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ attribute: 'price', locale, search: query });
      fetch(`/api/search/distribution?${params}`, { signal: controller.signal })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
        .then((data: { total: { value: number; exact: boolean } }) => setCount(data.total))
        .catch(() => {
          if (!controller.signal.aborted) setCount(null);
        });
    }, COUNT_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, locale]);
  return count;
}

const ICONS: Readonly<Record<PropertyTabId, string>> = {
  housing: 'M3 9l7-6 7 6v8h-5v-5H8v5H3z',
  commercial: 'M3 7h14v10H3zM7 7V4h6v3M3 11h14',
  land: 'M2 16l5-9 4 6 2-3 5 6zM14 5h.01',
  building: 'M5 17V3h10v14M8 6h1M11 6h1M8 9h1M11 9h1M8 12h1M11 12h1M9 17v-2h2v2',
  timeshare: 'M10 3a7 7 0 107 7M10 6v4l3 2M14 3h3v3',
  tourism: 'M3 9a7 6 0 0114 0zM10 9v8M7 17h6',
};

function TabIcon({ id }: { readonly id: PropertyTabId }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 20 20"
      className="size-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={ICONS[id]} />
    </svg>
  );
}
