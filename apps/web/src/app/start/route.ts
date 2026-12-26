import { cookies } from 'next/headers';
import { loggedIn } from '../../lib/site.server';
import { PANEL_COOKIE, START_MARK } from '../../lib/start';

export const dynamic = 'force-dynamic';

/** Where the installed app begins (manifest.ts): the website, or straight the panel of a role that works in it (owner rule 26/12/2026). */
export async function GET(): Promise<Response> {
  const panel = (await loggedIn()) && (await cookies()).has(PANEL_COOKIE);
  return new Response(null, { status: 307, headers: { Location: panel ? `/app${START_MARK}` : '/', 'Cache-Control': 'no-store' } });
}
