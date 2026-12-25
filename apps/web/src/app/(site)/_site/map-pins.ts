import type { SiteSpot } from './site-types';

/** A pin of the locked design is about so big; closer ones become one ("5 properties"). */
const WIDE = 92;
const HIGH = 40;

/** Which places stand together at this zoom: `at` says where on the screen a place is. */
export function groupPins(spots: readonly SiteSpot[], at: (spot: SiteSpot) => { x: number; y: number }): SiteSpot[][] {
  const groups: { x: number; y: number; spots: SiteSpot[] }[] = [];
  for (const spot of spots) {
    const { x, y } = at(spot);
    const near = groups.find((g) => Math.abs(g.x - x) < WIDE && Math.abs(g.y - y) < HIGH);
    if (near) near.spots.push(spot);
    else groups.push({ x, y, spots: [spot] });
  }
  return groups.map((g) => g.spots);
}
