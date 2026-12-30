'use client';

import { categoryLook } from '@argus/config';
import { Alert, Button, Card, Field, Input } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { useRouter } from '../../i18n/navigation';
import {
  categoryLeaves,
  categoryTrail,
  searchCategories,
  type CategoryTreeNode,
} from '../../lib/category-search';
import { updateListingAction } from '../../server/actions/listings';
import { CategoryIcon } from '../world/category-icon';
import { useStepSave, type StepContext } from './step-nav';

/**
 * Kategori seçimi: arama veya ağaçta gezinme. İlan yalnızca alt kategorisi olmayan kategoride
 * verilir. Yeni ilanda seçim adrese yazılır (taslak, bilgiler adımında oluşur).
 */
export function CategoryStep({
  tree,
  context,
  currentId,
  target = '/post-listing',
}: {
  readonly tree: readonly CategoryTreeNode[];
  readonly context: StepContext | null;
  readonly currentId: string | null;
  /** Seçimin yazılacağı sayfa (`?category=`); taslağı olan ilanda kullanılmaz. */
  readonly target?: '/post-listing' | '/wanted/new';
}) {
  const t = useTranslations('web.wizard.category');
  const router = useRouter();
  const leaves = useMemo(() => categoryLeaves(tree), [tree]);
  const [query, setQuery] = useState('');
  const [trail, setTrail] = useState<readonly CategoryTreeNode[]>(() =>
    currentId ? categoryTrail(tree, currentId).slice(0, -1) : [],
  );
  const step = useStepSave(
    context ?? { listingId: '', steps: ['category', 'details'], step: 'category' },
  );
  const results = searchCategories(leaves, query);
  const level = trail.at(-1)?.children ?? tree;

  const choose = (id: string) => {
    if (!context) {
      router.push({ pathname: target, query: { category: id } });
      return;
    }
    if (id === currentId) {
      step.go('details');
      return;
    }
    step.save(() => updateListingAction(context.listingId, { categoryId: id }), 'details');
  };

  const open = (node: CategoryTreeNode) => {
    if (node.children.length === 0) choose(node.id);
    else setTrail([...trail, node]);
  };

  return (
    <Card className="flex flex-col gap-5">
      <Field id="category-search" label={t('search')} hint={t('searchHint')}>
        <Input
          id="category-search"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          autoComplete="off"
        />
      </Field>
      {currentId && context ? <Alert tone="warning">{t('changeWarning')}</Alert> : null}
      {step.state.status === 'error' && step.state.message ? (
        <Alert tone="danger">{step.state.message}</Alert>
      ) : null}

      {query.trim() ? (
        <ul className="flex flex-col divide-y divide-border" data-testid="category-results">
          {results.length === 0 ? (
            <li className="py-3 text-sm text-muted-foreground">{t('noResults')}</li>
          ) : (
            results.map((leaf) => (
              <li key={leaf.id}>
                <button
                  type="button"
                  disabled={step.pending}
                  onClick={() => choose(leaf.id)}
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
      ) : (
        <div className="flex flex-col gap-3">
          <nav aria-label={t('trail')} className="flex flex-wrap items-center gap-1 text-sm">
            <Button variant="link" size="sm" className="px-0" onClick={() => setTrail([])}>
              {t('all')}
            </Button>
            {trail.map((node, i) => (
              <span key={node.id} className="flex items-center gap-1">
                <span aria-hidden>›</span>
                <Button
                  variant="link"
                  size="sm"
                  className="px-0"
                  onClick={() => setTrail(trail.slice(0, i + 1))}
                >
                  {node.name}
                </Button>
              </span>
            ))}
          </nav>
          <ul className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3" data-testid="category-level">
            {level.map((node) => (
              <li key={node.id}>
                <button
                  type="button"
                  disabled={step.pending}
                  onClick={() => open(node)}
                  aria-current={node.id === currentId ? 'true' : undefined}
                  className="flex size-full items-center gap-3 rounded-xl border border-border bg-card p-3 text-left font-semibold transition-colors hover:border-primary hover:bg-muted aria-[current=true]:border-primary motion-reduce:transition-none"
                >
                  <CategoryIcon {...categoryLook(node.key, node.icon)} />
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{node.name}</span>
                  {node.children.length > 0 ? <span aria-hidden>›</span> : null}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
