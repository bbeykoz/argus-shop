'use client';

import type { FormState } from '@argus/bff';
import { IDLE } from '@argus/bff';
import { Button } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { cancelViewingAction } from '../../server/actions/viewings';
import { FormAlert } from '../form-parts';

/** Randevuyu iptal: ilk dokunuş sorar, ikincisi iptal eder. */
export function CancelViewing({ id }: { readonly id: string }) {
  const t = useTranslations('web.viewings');
  const [asking, setAsking] = useState(false);
  const [state, setState] = useState<FormState>(IDLE);
  const [pending, start] = useTransition();
  if (!asking) {
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => setAsking(true)}
        data-testid="viewing-cancel"
      >
        {t('cancel')}
      </Button>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={() => start(async () => setState(await cancelViewingAction(id)))}
          data-testid="viewing-cancel-confirm"
        >
          {t('cancelConfirm')}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => setAsking(false)}>
          {t('keep')}
        </Button>
      </div>
      <FormAlert state={state} />
    </div>
  );
}
