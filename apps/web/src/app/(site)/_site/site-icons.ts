import type { PropertyForm } from '@aangan/validation';
import { typeIcon } from '../../app/_property/property-types';

// Icon paths of Website-LOCKED.dc.html (24x24, stroke icons).
const HOME = 'M5 12l-2 0l9-9l9 9l-2 0M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7M9 21v-6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v6';
const BUILDING = 'M3 21h18M5 21V7l8-4v18M19 21V11l-6-4M9 9v.01M9 12v.01M9 15v.01M9 18v.01';
const KEY = 'M4 15a4 4 0 1 0 8 0a4 4 0 1 0-8 0M10.85 12.15L19 4M18 5l2 2M15 8l2 2';
const SHIELD = 'M12 3l7 3v6c0 4.5-3 7.5-7 9c-4-1.5-7-4.5-7-9V6zM9 12l2 2l4-4';

export const FUNNEL = 'M4 4h16l-6 8v6l-4 2v-8z';
export const SITE_ICON = {
  home: HOME,
  building: BUILDING,
  compass: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM15.5 8.5l-2 5l-5 2l2-5z',
  lines: 'M4 6h16M4 12h16M4 18h10',
  info: 'M12 9h.01M11 12h1v4h1M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18z',
  steps: 'M4 6h16M4 12h10M4 18h6',
  shield: SHIELD,
  tick: 'M5 12l5 5l10-10',
  plus: 'M12 5v14M5 12h14',
  pin: 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5a2.5 2.5 0 0 0 0 5',
  search: 'M10 17a7 7 0 1 0 0-14a7 7 0 0 0 0 14zM21 21l-6-6',
  eye: 'M2 12s3.5-7 10-7s10 7 10 7s-3.5 7-10 7s-10-7-10-7zM12 15a3 3 0 1 0 0-6a3 3 0 0 0 0 6',
  clock: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM12 7v5l3 3',
  phone: 'M7 4a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2zM12 17v.01',
  counter: 'M4 8h16v11H4zM9 8V5h6v3M4 13h16',
} as const;

/** The three promises, the three wishes and the four professions, in the order of the texts. */
export const WHY_ICONS = ['M18 5H7h3a4 4 0 0 1 0 8H7l6 6M7 9h11', SHIELD, 'M5 4h4l2 5l-2.5 1.5a11 11 0 0 0 5 5l1.5-2.5l5 2v4a2 2 0 0 1-2 2a16 16 0 0 1-15-15a2 2 0 0 1 2-2'];
export const WANT_ICONS = [HOME, 'M12 2v6M9 5l3-3l3 3M4 11h16v10H4zM9 21v-5h6v5', KEY];
export const PRO_ICONS = [
  'M3 9a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13a20 20 0 0 0 18 0',
  BUILDING,
  'M3 20h18M5 20l4-9l4 5l3-4l3 8M9 6a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
  'M3 21h18M3 7l2-4h14l2 4zM3 7v1a3 3 0 0 0 6 0a3 3 0 0 0 6 0a3 3 0 0 0 6 0V7M5 21V11M19 21V11M9 21v-5h6v5',
];

/** Kinds of property that have a picture of their own on the website; every other kind has the one of the panels. */
const LAND = PRO_ICONS[2] as string;
const KIND: Record<string, string> = { '101': BUILDING, '102': HOME, '103': HOME, '104': 'M4 4h16v16H4zM4 12h16M12 4v16', '105': LAND, '106': LAND, '107': PRO_ICONS[3] as string, '108': PRO_ICONS[0] as string };
export const kindIcon = (typeId: string | null, form: PropertyForm | null): string => KIND[typeId?.startsWith('01992000-0000-7000-8000-0000000001') ? typeId.slice(-3) : ''] ?? typeIcon(typeId, form);
