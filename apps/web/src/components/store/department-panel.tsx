'use client';

import type { DepartmentId } from '@argus/config';
import { cn } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState, type PointerEvent } from 'react';
import type { FreshProduct, MenuDepartment, MenuGroup } from '../../lib/departments';
import { CategoryIcon } from '../world/category-icon';

/** Yeni gelenlerin durumu; `failed` olunca bölüm çizilmez. */
export type FreshState = readonly FreshProduct[] | 'loading' | 'failed';

/** Grupta ilk bakışta görünen seçenek; kalanı "Daha Fazla Gör" ile yerinde açılır. */
const VISIBLE_OPTIONS = 5;

/**
 * Bölüm panelinin içi: solda simgeli bölümler, ortada gruplu seçenekler, yanda bölümün yeni
 * ürünleri. Geniş ekran panelinde ve telefonun tam ekran penceresinde aynıdır.
 */
export function DepartmentPanel({
  idPrefix,
  departments,
  current,
  fresh,
  onSelect,
  onHover,
  onLeave,
}: {
  readonly idPrefix: string;
  readonly departments: readonly MenuDepartment[];
  readonly current: MenuDepartment;
  readonly fresh: FreshState;
  readonly onSelect: (id: DepartmentId) => void;
  readonly onHover: (id: DepartmentId, event: PointerEvent) => void;
  readonly onLeave: () => void;
}) {
  const t = useTranslations('web.departments');
  const titleId = `${idPrefix}-department`;
  return (
    <div className="grid h-full grid-cols-[6.75rem_minmax(0,1fr)] lg:grid-cols-[13rem_minmax(0,1fr)]">
      <ul
        aria-label={t('list')}
        className="flex flex-col gap-0.5 overflow-y-auto border-r border-border bg-muted/40 p-1.5 lg:p-2.5"
        data-testid="departments-list"
      >
        {departments.map((department) => {
          const on = department.id === current.id;
          return (
            <li key={department.id}>
              <button
                type="button"
                aria-current={on ? 'true' : undefined}
                onClick={() => onSelect(department.id)}
                onPointerEnter={(event) => onHover(department.id, event)}
                onPointerLeave={onLeave}
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-lg px-1.5 py-2.5 text-center text-[0.6875rem] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none max-lg:flex-col max-lg:gap-1 lg:px-3 lg:text-left lg:text-sm',
                  on ? 'bg-accent-muted text-accent' : 'hover:bg-muted',
                )}
                data-testid={`departments-list-${department.id}`}
              >
                <CategoryIcon
                  icon={department.icon}
                  tint={department.tint}
                  className="size-9 rounded-xl lg:size-7 lg:rounded-lg"
                />
                <span className="min-w-0 flex-1 max-lg:w-full max-lg:break-words">
                  {department.name}
                </span>
                {on ? (
                  <svg
                    aria-hidden
                    viewBox="0 0 20 20"
                    width={14}
                    height={14}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2.5}
                    className="shrink-0 max-lg:hidden"
                  >
                    <path d="M7 4l6 6-6 6" />
                  </svg>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>

      <section
        aria-labelledby={titleId}
        className="flex min-w-0 flex-col gap-5 overflow-y-auto p-4 lg:p-6"
        data-testid="department-content"
        data-department={current.id}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h3 id={titleId} className="text-lg font-bold">
            {current.name}
          </h3>
          <a
            href={current.href}
            className="text-sm font-semibold text-accent hover:underline"
            data-testid="department-all"
          >
            {t('seeAll', { name: current.name })}
          </a>
        </div>
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_17rem]">
          <div className="grid grid-cols-1 content-start gap-x-6 gap-y-5 min-[30rem]:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {current.groups.map((group) => (
              // Bölüm değişince "Daha Fazla Gör" kapalı başlar.
              <Group key={`${current.id}-${group.id}`} group={group} />
            ))}
          </div>
          {fresh === 'failed' ? null : (
            <Fresh
              products={fresh === 'loading' ? null : fresh}
              title={t('fresh')}
              empty={t('freshEmpty')}
            />
          )}
        </div>
      </section>
    </div>
  );
}

function Group({ group }: { readonly group: MenuGroup }) {
  const t = useTranslations('web.departments');
  const [all, setAll] = useState(false);
  const more = group.options.length > VISIBLE_OPTIONS;
  const options = all ? group.options : group.options.slice(0, VISIBLE_OPTIONS);
  return (
    <div className="flex min-w-0 flex-col gap-1.5" data-testid={`department-group-${group.id}`}>
      {group.href ? (
        <a
          href={group.href}
          className="group flex items-center gap-1 font-bold text-accent hover:underline"
        >
          {group.name}
          <svg
            aria-hidden
            viewBox="0 0 20 20"
            width={12}
            height={12}
            fill="none"
            stroke="currentColor"
            strokeWidth={2.5}
            className="shrink-0 transition-transform motion-safe:group-hover:translate-x-0.5"
          >
            <path d="M7 4l6 6-6 6" />
          </svg>
        </a>
      ) : (
        <span className="font-bold text-accent">{group.name}</span>
      )}
      <ul className="flex flex-col text-sm">
        {options.map((option) => (
          <li key={option.id}>
            <a
              href={option.href}
              className="block rounded py-1 hover:text-accent hover:underline max-lg:py-2"
              data-testid="department-option"
            >
              {option.name}
            </a>
          </li>
        ))}
      </ul>
      {more ? (
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll((value) => !value)}
          className="flex items-center gap-1 self-start rounded text-sm font-semibold underline underline-offset-2 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-lg:py-2"
          data-testid="department-more"
        >
          {all ? t('less') : t('more')}
          <svg
            aria-hidden
            viewBox="0 0 20 20"
            width={14}
            height={14}
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            className={cn(
              'transition-transform motion-reduce:transition-none',
              all ? 'rotate-180' : '',
            )}
          >
            <path d="M5 8l5 5 5-5" />
          </svg>
        </button>
      ) : null}
    </div>
  );
}

function Fresh({
  products,
  title,
  empty,
}: {
  /** `null`: henüz gelmedi (iskelet gösterilir). */
  readonly products: readonly FreshProduct[] | null;
  readonly title: string;
  readonly empty: string;
}) {
  return (
    <aside
      className="flex flex-col gap-2 rounded-xl border border-border bg-muted/40 p-3 max-xl:order-first"
      data-testid="department-fresh"
      aria-busy={products === null}
    >
      <h4 className="text-xs font-bold uppercase tracking-widest text-muted-foreground">{title}</h4>
      {products?.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 xl:grid-cols-2 max-sm:[&>li:nth-child(4)]:hidden">
          {products
            ? products.map((product) => (
                <li key={product.id} className="min-w-0">
                  <a
                    href={product.href}
                    title={product.title}
                    className="group block rounded-lg sm:max-xl:flex sm:max-xl:items-center sm:max-xl:gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    data-testid="department-fresh-item"
                  >
                    <span className="block aspect-square overflow-hidden rounded-lg bg-muted sm:max-xl:size-14 sm:max-xl:shrink-0">
                      {/* Depodaki 320 px küçük görsel. */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={product.cover}
                        alt=""
                        width={160}
                        height={160}
                        className="h-full w-full object-cover transition duration-300 motion-safe:group-hover:scale-110 motion-reduce:transition-none"
                      />
                    </span>
                    <span className="mt-1 block min-w-0">
                      <span className="block truncate text-xs group-hover:text-accent max-sm:sr-only">
                        {product.title}
                      </span>
                      {product.price ? (
                        <span className="block truncate text-xs font-bold text-price">
                          {product.price}
                        </span>
                      ) : null}
                    </span>
                  </a>
                </li>
              ))
            : Array.from({ length: 4 }, (_, i) => (
                <li
                  key={i}
                  aria-hidden
                  className="aspect-square rounded-lg bg-muted motion-safe:animate-pulse sm:max-xl:aspect-auto sm:max-xl:h-14"
                />
              ))}
        </ul>
      )}
    </aside>
  );
}
