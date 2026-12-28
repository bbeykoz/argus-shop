import { indexMetadata, PropertyIndexPage } from '../../../../components/property-index/index-page';

type Props = PageProps<'/[locale]/property-index/[city]'>;

export const generateMetadata = async ({ params }: Props) => indexMetadata([(await params).city]);

/** Emlak endeksi: il (ADR-0132). */
export default async function CityIndexPage({ params }: Props) {
  return <PropertyIndexPage slugs={[(await params).city]} />;
}
