import { readHome } from '../../lib/site.server';
import { HomeScreen } from './_site/HomeScreen';

export default async function HomePage() {
  return <HomeScreen initial={await readHome()} />;
}
