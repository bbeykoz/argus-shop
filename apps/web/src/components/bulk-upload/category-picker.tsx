'use client';

import { categoryLook } from '@argus/config';
import { Button, Field, fieldAria, Input } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import {
  categoryLeaves,
  searchCategories,
  type CategoryLeaf,
  type CategoryTreeNode,
} from '../../lib/category-search';
import { CategoryIcon } from '../world/category-icon';

/** Toplu yüklemenin kategorisi: aranır, seçilince tek satır olur. */
export function CategoryPicker({
  tree,
  value,
  onChange,
}: {
  readonly tree: readonly CategoryTreeNode[];
  readonly value: CategoryLeaf | null;
  readonly onChange: (leaf: CategoryLeaf | null) => void;
}) {
  const t = useTranslations('web.bulkUpload.category');
  const tCategory = useTranslations('web.wizard.category');
  const leaves = useMemo(() => categoryLeaves(tree), [tree]);
  const [query, setQuery] = useState('');
  const results = searchCategories(leaves, query, 8);

  if (value) {
    return (
      <div
        className="flex items-center gap-3 rounded-xl border border-primary bg-primary/10 p-3"
        data-testid="bulk-category"
      >
        <CategoryIcon {...categoryLook(value.key, value.icon)} className="size-10 rounded-xl" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-semibold">{value.name}</span>
          <span className="truncate text-xs text-muted-foreground">
            {value.parents.join(' › ')}
          </span>
        </span>
        <Button variant="outline" size="sm" onClick={() => onChange(null)}>
          {t('change')}
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <Field id="bulk-category-search" label={tCategory('search')} hint={t('hint')}>
        <Input
          {...fieldAria('bulk-category-search', undefined, true)}
          type="search"
          value={query}
          autoComplete="off"
          onChange={(event) => setQuery(event.target.value)}
        />
      </Field>
      {query.trim() ? (
        <ul className="flex flex-col divide-y divide-border" data-testid="bulk-category-results">
          {results.length === 0 ? (
            <li className="py-3 text-sm text-muted-foreground">{t('none')}</li>
          ) : (
            results.map((leaf) => (
              <li key={leaf.id}>
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    onChange(leaf);
                  }}
                  className="flex w-full items-center gap-3 py-2.5 text-left hover:text-primary"
                >
                  <CategoryIcon
                    {...categoryLook(leaf.key, leaf.icon)}
                    className="size-10 rounded-xl"
                  />
                  <span className="flex flex-col gap-0.5">
                    <span className="font-medium">{leaf.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {leaf.parents.join(' › ')}
                    </span>
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}
