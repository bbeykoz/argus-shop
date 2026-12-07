'use client';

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
import { useStepSave, type StepContext } from './step-nav';

/**
 * Kategori seçimi: arama veya ağaçta gezinme. İlan yalnızca alt kategorisi olmayan kategoride
 * verilir. Yeni ilanda seçim adrese yazılır (taslak, bilgiler adımında oluşur).
 */
export function CategoryStep({
  tree,
  context,
  currentId,
}: {
  readonly tree: readonly CategoryTreeNode[];
  readonly context: StepContext | null;
  readonly currentId: string | null;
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
      router.push({ pathname: '/post-listing', query: { category: id } });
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
                  className="flex w-full flex-col items-start gap-0.5 py-3 text-left hover:text-primary"
                >
                  <span className="font-medium">{leaf.name}</span>
                  <span className="text-xs text-muted-foreground">{leaf.parents.join(' › ')}</span>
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
          <ul className="grid gap-2 sm:grid-cols-2" data-testid="category-level">
            {level.map((node) => (
              <li key={node.id}>
                <button
                  type="button"
                  disabled={step.pending}
                  onClick={() => open(node)}
                  aria-current={node.id === currentId ? 'true' : undefined}
                  className="flex w-full items-center justify-between rounded-lg border border-border bg-card px-4 py-3 text-left font-medium hover:border-primary aria-[current=true]:border-primary"
                >
                  {node.name}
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
