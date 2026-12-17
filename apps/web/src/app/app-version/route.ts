import { NextResponse } from 'next/server';
import { OWN_VERSION } from '../../lib/app-version';

export const dynamic = 'force-dynamic';

/** The version of the website that is live right now: open copies compare themselves with this (V5-19). */
export function GET() {
  return NextResponse.json(OWN_VERSION, { headers: { 'Cache-Control': 'no-store' } });
}
