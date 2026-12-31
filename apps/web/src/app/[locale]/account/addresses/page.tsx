import { getTranslations } from 'next-intl/server';
import { AddressBook } from '../../../../components/orders/address-book';
import { Section } from '../../../../components/page-shell';
import { loadAddressBook } from '../../../../server/addresses';
import { pageContext } from '../../../../server/context';
import { loadPlaces } from '../../../../server/listings';
import { requireUser } from '../../../../server/require-user';

/** Adreslerim: ödeme sayfasında tek dokunuşla seçilen teslimat adresleri (ADR-0126). */
export default async function AddressesPage() {
  await requireUser('/account/addresses');
  const t = await getTranslations('web.addresses');
  const { config } = await pageContext();
  const [book, regions] = await Promise.all([loadAddressBook(), loadPlaces()]);
  const points = config.shipping.pointDelivery;
  return (
    <Section title={t('title')} description={t('description')}>
      <AddressBook
        book={book}
        regions={regions}
        pointCarriers={points.enabled ? points.carriers : []}
        postalCode={config.shipping.postalCode}
      />
    </Section>
  );
}
