'use client';

import { Input } from '@argus/ui';
import { useId, useState } from 'react';
import { filterFaq, type FaqGroup } from '../../lib/faq';

/**
 * Soru listesi ve anında süzme. Metinler sayfadan gelir: uzun yanıtlar her sayfanın çeviri paketine
 * girmez. Yanıtlar `<details>` içinde: betik olmadan da açılır.
 */
export function FaqList({
  groups,
  searchLabel,
  emptyText,
}: {
  readonly groups: readonly FaqGroup[];
  readonly searchLabel: string;
  readonly emptyText: string;
}) {
  const [query, setQuery] = useState('');
  const id = useId();
  const shown = filterFaq(groups, query);
  const searching = query.trim() !== '';
  return (
    <div className="flex flex-col gap-8">
      <Input
        id={id}
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        aria-label={searchLabel}
        placeholder={searchLabel}
        className="h-12 rounded-xl px-4 text-base"
        data-testid="faq-search"
      />
      <p role="status" className={shown.length > 0 ? 'sr-only' : 'text-muted-foreground'}>
        {shown.length > 0 ? '' : emptyText}
      </p>
      {shown.map((group) => (
        <section
          key={group.id}
          id={group.id}
          aria-labelledby={`${id}-${group.id}`}
          className="flex scroll-mt-28 flex-col gap-3"
        >
          <h2 id={`${id}-${group.id}`} className="text-xl font-bold">
            {group.title}
          </h2>
          <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
            {group.items.map((item) => (
              <details
                // Aramaya geçince eşleşen yanıtlar açık gelir.
                key={`${item.id}-${searching}`}
                open={searching}
                className="faq-item group"
                data-testid={`faq-${item.id}`}
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
                  {item.question}
                  <span aria-hidden className="faq-mark" />
                </summary>
                <p className="px-5 pb-5 leading-relaxed whitespace-pre-line text-muted-foreground">
                  {item.answer}
                </p>
              </details>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
