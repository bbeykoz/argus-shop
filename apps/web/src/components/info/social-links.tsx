import type { CompanyConfig, SocialLink } from '@argus/config';
import { socialAccounts } from '../../lib/company';

/** Platform adları özel addır: çevrilmez. */
const NAMES: Record<SocialLink, string> = {
  instagram: 'Instagram',
  facebook: 'Facebook',
  x: 'X',
  youtube: 'YouTube',
  tiktok: 'TikTok',
  linkedin: 'LinkedIn',
};

/** Panelde adresi girilmiş sosyal hesaplar; hiçbiri yoksa satır yoktur. */
export function SocialLinks({
  company,
  label,
}: {
  readonly company: CompanyConfig;
  readonly label: string;
}) {
  const accounts = socialAccounts(company);
  if (accounts.length === 0) return null;
  return (
    <ul aria-label={label} className="flex flex-wrap gap-2" data-testid="social-links">
      {accounts.map(({ name, url }) => (
        <li key={name}>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer me"
            className="inline-flex h-9 items-center rounded-full border border-current/25 px-4 text-sm font-semibold hover:bg-current/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {NAMES[name]}
          </a>
        </li>
      ))}
    </ul>
  );
}
