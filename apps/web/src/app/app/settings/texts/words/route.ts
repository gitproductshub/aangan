import { PAGE_SIZES } from '@aangan/validation';
import type { NextRequest } from 'next/server';
import { allTexts } from '../../../../../lib/changed-texts';
import { changedNow, ourTexts } from '../../../../../lib/texts.server';
import { findWords, TEXT_GROUPS } from '../../../_admin/own-texts';

const count = (value: string | null, most: number, otherwise: number) => (/^\d{1,4}$/.test(value ?? '') ? Math.min(most, Math.max(1, Number(value))) : otherwise);

/** The words of Aangan by searching, for Super Admin's page. They are the texts every visitor gets with the pages: nothing here is of a member. */
export async function GET(request: NextRequest) {
  const asked = request.nextUrl.searchParams;
  const ours = await ourTexts();
  const found = findWords({ en: allTexts(ours.en), hi: allTexts(ours.hi), gu: allTexts(ours.gu) }, await changedNow(), {
    q: (asked.get('q') ?? '').slice(0, 100),
    group: TEXT_GROUPS.find((g) => g === asked.get('group')) ?? null,
    only: asked.get('only') === '1',
    page: count(asked.get('page'), 9999, 1),
    rows: count(asked.get('rows'), Math.max(...PAGE_SIZES), 20),
  });
  return Response.json(found, { headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
}
