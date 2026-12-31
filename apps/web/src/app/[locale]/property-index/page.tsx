import { indexMetadata, PropertyIndexPage } from '../../../components/property-index/index-page';

export const generateMetadata = () => indexMetadata([]);

/** Emlak endeksi: ülke (ADR-0132). */
export default function CountryIndexPage() {
  return <PropertyIndexPage slugs={[]} />;
}
