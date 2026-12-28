import { SOCIAL_LINKS, type CompanyConfig, type SocialLink } from '@argus/config';

const COMPANY_FIELDS = [
  'legalName',
  'address',
  'registryNumber',
  'taxNumber',
  'email',
  'phone',
] as const;

/** Panelde doldurulmuş şirket bilgileri; boş alan sayfada yer almaz. */
export function companyRows(company: CompanyConfig) {
  return COMPANY_FIELDS.map((field) => ({ field, value: company[field].trim() })).filter(
    (row) => row.value !== '',
  );
}

export function socialAccounts(company: CompanyConfig) {
  return (Object.keys(SOCIAL_LINKS) as SocialLink[])
    .map((name) => ({ name, url: company.social[name] }))
    .filter((account) => account.url !== '');
}
