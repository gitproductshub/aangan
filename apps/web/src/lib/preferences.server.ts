import { cookies } from 'next/headers';
import { readPreferences, type Preferences } from './preferences';

export async function getPreferences(): Promise<Preferences> {
  const jar = await cookies();
  return readPreferences((name) => jar.get(name)?.value);
}
