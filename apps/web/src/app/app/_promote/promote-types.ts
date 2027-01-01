import type { EventKind, InThree, PaidPlace } from '@aangan/validation';
import type { BadgeTone } from '../../../components/Chip';
import { fill } from '../../../i18n/config';
import type { Messages } from '../../../i18n/en';
import { ROLE_ICONS } from '../../../lib/role-icons';
import { rupees } from '../../../lib/money';
import { FACE, MEGAPHONE } from '../../../lib/page-icons';
import { ADD_ICON, SECTION_ICON } from '../../../lib/panel-nav';
import { days } from '../_admin/member-types';

/** Answer of GET /my-places (apps/api/src/places/my-places.service.ts). */
export interface PlaceOffer {
  what: PaidPlace;
  price: number;
  /** null = until the event is over. */
  days: number | null;
  ready: boolean;
  full: boolean;
}
export interface BannerAsk {
  title: string;
  line: string | null;
  place: string | null;
  price: string | null;
  link: string;
}
export interface EventAsk {
  kind: EventKind;
  title: string;
  about: string;
  cityId: string | null;
  place: string | null;
  startsAt: string;
  endsAt: string;
  link: string | null;
}
type PlaceState = 'DRAFT' | 'ASKED' | 'NO' | 'PAY' | 'CHECK' | 'RUNS' | 'OVER';
export interface MyPlace {
  what: PaidPlace;
  /** null = his shop, or he himself. */
  ref: string | null;
  name: InThree;
  photo: string | null;
  state: PlaceState;
  until: string | null;
  bill: string | null;
  reason: string | null;
  ad: BannerAsk | EventAsk | null;
}
export interface MyPlaces {
  locked: boolean;
  offers: PlaceOffer[];
  mine: MyPlace[];
}
/** GET /my-places/links. */
export interface AdLink {
  link: string;
  of: 'PAGE' | 'PROPERTY' | 'PROJECT';
  name: InThree;
}

export const PLACE_ICON: Record<PaidPlace, string> = { PROPERTY: SECTION_ICON.home, PROJECT: SECTION_ICON.projects, SHOP: ROLE_ICONS.vendor, BROKER: FACE, BANNER: MEGAPHONE, EVENT: ADD_ICON.visit };
export const PLACE_TONE: Record<PlaceState, BadgeTone> = { DRAFT: 'warn', ASKED: 'warn', NO: 'bad', PAY: 'info', CHECK: 'warn', RUNS: 'ok', OVER: 'off' };
export const isAd = (what: PaidPlace): what is 'BANNER' | 'EVENT' => what === 'BANNER' || what === 'EVENT';
/** As it stands in the address of the server. */
export const adPath = (what: 'BANNER' | 'EVENT'): string => `/my-places/${what === 'BANNER' ? 'banners' : 'events'}`;
/** "₹199 for 7 days", "₹499, until it is over". */
export const priceText = (t: Messages['promote'], price: number, n: number | null, locale: string): string => (n === null ? `${rupees(price)}, ${t.untilOver}` : fill(t.priceFor, { a: rupees(price), d: days(n, locale) }));
/** Still his to change: Aangan did not say yes yet. */
export const mayChange = ({ state }: MyPlace): boolean => state === 'DRAFT' || state === 'ASKED' || state === 'NO';
/** What he can pay for now: the first time, or some more days. An event is paid once. */
export const mayPay = ({ what, state }: MyPlace): boolean => state === 'PAY' || (what !== 'EVENT' && (state === 'RUNS' || state === 'OVER'));
