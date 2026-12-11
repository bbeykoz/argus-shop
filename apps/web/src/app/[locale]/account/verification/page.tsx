import { formatDate } from '@argus/i18n';
import { Alert, Badge, Button } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { Section } from '../../../../components/page-shell';
import { SellerAccountButton } from '../../../../components/seller-account-button';
import {
  BankAccountForm,
  BusinessDocumentForm,
  BusinessForm,
  IdentityForm,
  TaxInfoForm,
  type BusinessValues,
} from '../../../../components/verification-forms';
import { Link } from '../../../../i18n/navigation';
import { removeBankAccountAction } from '../../../../server/actions/verification';
import { api } from '../../../../server/api';
import { pageContext } from '../../../../server/context';
import { requireUser } from '../../../../server/require-user';
import { loadTaxInfo } from '../../../../server/wallet';

interface KycStatus {
  readonly level: number;
  readonly identity: 'none' | 'pending' | 'verified' | 'rejected';
  readonly business: 'DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED' | null;
}

interface BankAccountView {
  readonly id: string;
  readonly ibanMasked: string;
  readonly holderName: string;
  readonly isDefault: boolean;
}

interface SellerAccountView {
  readonly status: 'NONE' | 'PENDING' | 'ACTIVE' | 'REJECTED';
  readonly reason: string | null;
}

type BusinessView = BusinessValues & {
  readonly status: 'DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED';
  readonly reviewNote: string | null;
};

const LEVELS = [0, 1, 2, 3] as const;
const EDITABLE = new Set(['DRAFT', 'REJECTED']);

export default async function VerificationPage() {
  const me = await requireUser('/account/verification');
  const t = await getTranslations('web.verification');
  const { config, locale } = await pageContext();
  const [kyc, banks, business, seller, taxInfo] = await Promise.all([
    api<KycStatus>('/v1/me/kyc'),
    api<BankAccountView[]>('/v1/me/bank-accounts'),
    api<BusinessView | null>('/v1/me/business'),
    api<SellerAccountView>('/v1/me/seller-account'),
    loadTaxInfo(),
  ]);
  const sellerStatus = seller.ok ? seller.data.status : 'NONE';
  const status = kyc.ok ? kyc.data : null;
  const level = status?.level ?? me.kycLevel;
  const identityVerified = status?.identity === 'verified';
  const businessView = business.ok ? business.data : null;
  const birthDateText = taxInfo?.birthDate
    ? formatDate(new Date(`${taxInfo.birthDate}T00:00:00Z`), locale, 'UTC')
    : null;
  const taxStatus = !taxInfo
    ? null
    : taxInfo.completed
      ? 'completed'
      : taxInfo.required
        ? 'required'
        : 'notRequired';

  return (
    <>
      <Section title={t('title')} description={t('body')}>
        <p className="font-medium" data-testid="kyc-level">
          {t('current', { level })}
        </p>
        <ol className="flex flex-col gap-2">
          {LEVELS.map((value) => (
            <li key={value} className="flex items-center gap-2 text-sm">
              <Badge tone={value <= level ? 'trust' : 'neutral'}>{value}</Badge>
              {t(`levels.${value}`)}
            </li>
          ))}
        </ol>
      </Section>

      <Section title={t('identity.title')} description={t('identity.body')}>
        {identityVerified ? (
          <Alert tone="success" role="status">
            {t('identity.verified')}
          </Alert>
        ) : !me.phoneVerified ? (
          <Alert>
            <Link href="/account/phone" className="font-medium text-primary underline">
              {t('needsPhone')}
            </Link>
          </Alert>
        ) : (
          <>
            {status?.identity === 'pending' ? <Alert>{t('identity.pending')}</Alert> : null}
            {status?.identity === 'rejected' ? (
              <Alert tone="warning">{t('identity.rejected')}</Alert>
            ) : null}
            <IdentityForm nationalIdType={config.nationalIdType} />
          </>
        )}
      </Section>

      <Section title={t('bank.title')} description={t('bank.body')}>
        {identityVerified ? (
          <>
            <ul className="flex flex-col divide-y divide-border" data-testid="bank-accounts">
              {banks.ok && banks.data.length > 0 ? (
                banks.data.map((account) => (
                  <li
                    key={account.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div>
                      <p className="font-mono text-sm">{account.ibanMasked}</p>
                      <p className="text-xs text-muted-foreground">{account.holderName}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {account.isDefault ? <Badge tone="trust">{t('bank.default')}</Badge> : null}
                      <form action={removeBankAccountAction.bind(null, account.id)}>
                        <Button type="submit" variant="outline" size="sm">
                          {t('bank.remove')}
                        </Button>
                      </form>
                    </div>
                  </li>
                ))
              ) : (
                <li className="py-2 text-sm text-muted-foreground">{t('bank.empty')}</li>
              )}
            </ul>
            <BankAccountForm />
          </>
        ) : (
          <Alert>{t('bank.needsIdentity')}</Alert>
        )}
      </Section>

      <Section title={t('seller.title')} description={t('seller.body')}>
        <p className="text-sm" data-testid="seller-account-status">
          {t(`seller.status.${sellerStatus}`)}
        </p>
        {seller.ok && seller.data.reason ? (
          <Alert tone="warning">{seller.data.reason}</Alert>
        ) : null}
        {level >= 2 ? (
          <SellerAccountButton active={sellerStatus === 'ACTIVE'} />
        ) : (
          <Alert>{t('seller.needsLevel')}</Alert>
        )}
      </Section>

      {taxInfo?.applies && identityVerified && taxStatus ? (
        <Section title={t('taxInfo.title')} description={t('taxInfo.body')}>
          <Alert
            tone={
              taxStatus === 'required' ? 'warning' : taxStatus === 'completed' ? 'success' : 'info'
            }
            data-testid="tax-info-status"
          >
            {t(`taxInfo.${taxStatus}`)}
          </Alert>
          <TaxInfoForm initial={taxInfo} market={config.code} birthDateText={birthDateText} />
        </Section>
      ) : null}

      <Section title={t('business.title')} description={t('business.body')}>
        {identityVerified ? (
          <>
            {businessView ? (
              <p className="text-sm" data-testid="business-status">
                {t('business.statusLabel', {
                  status: t(`business.status.${businessView.status}`),
                })}
              </p>
            ) : null}
            {businessView?.reviewNote ? (
              <Alert tone="warning">{businessView.reviewNote}</Alert>
            ) : null}
            <BusinessForm
              types={config.businessIdTypes}
              initial={businessView}
              disabled={businessView !== null && !EDITABLE.has(businessView.status)}
            />
            {businessView && EDITABLE.has(businessView.status) ? <BusinessDocumentForm /> : null}
          </>
        ) : (
          <Alert>{t('business.needsIdentity')}</Alert>
        )}
      </Section>
    </>
  );
}
