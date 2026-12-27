'use client';

import { cn } from '@argus/ui';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

export interface DetailTab {
  readonly id: string;
  readonly label: string;
  readonly content: ReactNode;
}

/**
 * İlan sayfası sekmeleri (giydirme b2): bütün paneller sunucuda çizilir (arama motoru ve
 * JavaScript'siz okuma), istemci yalnızca hangisinin görüneceğini seçer. Ok tuşları, Home ve End.
 */
export function DetailTabs({
  tabs,
  label,
}: {
  readonly tabs: readonly DetailTab[];
  readonly label: string;
}) {
  const [active, setActive] = useState(0);
  const base = useId();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  // Bildirimden gelen bağlantı (`#tab-questions`) sekmeyi açar.
  const ids = tabs.map((tab) => tab.id).join(' ');
  useEffect(() => {
    const open = () => {
      const index = ids.split(' ').findIndex((id) => window.location.hash === `#tab-${id}`);
      if (index < 0) return;
      setActive(index);
      buttons.current[index]?.scrollIntoView({ block: 'center' });
    };
    open();
    window.addEventListener('hashchange', open);
    return () => window.removeEventListener('hashchange', open);
  }, [ids]);
  const move = (index: number) => {
    const next = (index + tabs.length) % tabs.length;
    setActive(next);
    buttons.current[next]?.focus();
  };
  const keyDown = (event: KeyboardEvent) => {
    const keys: Record<string, number> = {
      ArrowRight: active + 1,
      ArrowLeft: active - 1,
      Home: 0,
      End: tabs.length - 1,
    };
    const target = keys[event.key];
    if (target === undefined) return;
    event.preventDefault();
    move(target);
  };
  return (
    <section className="flex flex-col" data-testid="detail-tabs">
      <div
        role="tablist"
        aria-label={label}
        className="flex gap-1 overflow-x-auto border-b border-border print:hidden"
        onKeyDown={keyDown}
      >
        {tabs.map((tab, index) => (
          <button
            key={tab.id}
            ref={(element) => {
              buttons.current[index] = element;
            }}
            type="button"
            role="tab"
            id={`${base}-tab-${tab.id}`}
            aria-controls={`${base}-panel-${tab.id}`}
            aria-selected={index === active}
            tabIndex={index === active ? 0 : -1}
            onClick={() => setActive(index)}
            className={cn(
              '-mb-px whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none',
              index === active
                ? 'border-primary text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
            data-testid={`tab-${tab.id}`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {tabs.map((tab, index) => (
        <div
          key={tab.id}
          role="tabpanel"
          id={`${base}-panel-${tab.id}`}
          aria-labelledby={`${base}-tab-${tab.id}`}
          tabIndex={0}
          className={cn(
            'pt-4 focus-visible:outline-none',
            index !== active && 'hidden print:block',
          )}
          data-testid={`panel-${tab.id}`}
        >
          {/* Yazdırmada sekme çubuğu yok: her panel kendi başlığıyla basılır. */}
          <h2 className="hidden pb-2 text-lg font-semibold print:block">{tab.label}</h2>
          {tab.content}
        </div>
      ))}
    </section>
  );
}
