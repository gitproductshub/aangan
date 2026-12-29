import { readSearch } from '../../(site)/_site/site-links';
import { CustomerOnly } from '../_find/CustomerOnly';
import { SetupScreen } from '../_find/SetupScreen';

export default async function HomeSetupPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { city } = readSearch(await searchParams).search;
  return (
    <CustomerOnly>
      <SetupScreen key={city} city={city} />
    </CustomerOnly>
  );
}
