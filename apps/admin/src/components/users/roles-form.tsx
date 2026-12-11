'use client';

import { IDLE, type FormState } from '@argus/bff';
import type { Market } from '@argus/types';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { STAFF_ROLES, type StaffRole } from '../../lib/staff';
import { saveRolesAction } from '../../server/actions/users';
import { FormAlert, SubmitButton } from '../form-parts';

/**
 * Personel rolleri (yalnızca ADMIN, ADR-0052). Yönetici yalnızca yönettiği marketleri verip
 * alabilir; kullanıcının diğer market yetkileri API'de korunur. Tüm roller kaldırılınca market
 * yetkileri de kalkar.
 */
export function RolesForm({
  market,
  userId,
  roles,
  markets,
  manageable,
}: {
  readonly market: string;
  readonly userId: string;
  readonly roles: readonly StaffRole[];
  readonly markets: readonly Market[];
  readonly manageable: readonly Market[];
}) {
  const t = useTranslations('admin');
  const tc = useTranslations('common');
  const [state, action] = useActionState<FormState, FormData>(
    saveRolesAction.bind(null, market, userId),
    IDLE,
  );
  return (
    <form action={action} className="flex flex-col gap-4" noValidate data-testid="roles-form">
      <FormAlert state={state} />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-semibold">{t('users.roles.roles')}</legend>
        {STAFF_ROLES.map((role) => (
          <label key={role} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="roles"
              value={role}
              defaultChecked={roles.includes(role)}
              className="size-4 accent-primary"
            />
            {t(`roles.${role}`)}
          </label>
        ))}
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-semibold">{t('users.roles.markets')}</legend>
        {manageable.map((m) => (
          <label key={m} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="markets"
              value={m}
              defaultChecked={markets.includes(m)}
              className="size-4 accent-primary"
            />
            {tc(`market.${m}`)}
          </label>
        ))}
      </fieldset>
      <p className="text-xs text-muted-foreground">{t('users.roles.hint')}</p>
      <div>
        <SubmitButton>{t('users.roles.submit')}</SubmitButton>
      </div>
    </form>
  );
}
