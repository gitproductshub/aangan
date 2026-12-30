// Menu of every role's panel (Common p3-4, Client-11). Icons are the locked panel icons (Panel-UI-LOCKED navIcons /
// quick icons); the Broker menu is the locked one word for word (Home, Customers, Listings, Settings).
export type AccountRole = 'CUSTOMER' | 'BROKER' | 'BUILDER' | 'DEVELOPER' | 'VENDOR' | 'SUPER_ADMIN' | 'STAFF';
export type AccountStatus = 'PENDING' | 'DEMO' | 'ACTIVE' | 'DEMO_EXPIRED' | 'SUSPENDED' | 'BLOCKED' | 'CLOSED';

export type SectionId =
  | 'home'
  | 'customers'
  | 'listings'
  | 'enquiries'
  | 'projects'
  | 'services'
  | 'members'
  | 'approvals'
  | 'tickets'
  | 'settings';

export type AddItemId = 'listing' | 'unit' | 'customer' | 'visit' | 'deal' | 'requirement' | 'project' | 'service' | 'ticket' | 'member';

export const SECTION_ICON: Record<SectionId, string> = {
  home: 'M5 12l-2 0l9-9l9 9l-2 0M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7M9 21v-6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v6',
  customers: 'M5 7a4 4 0 1 0 8 0a4 4 0 1 0-8 0M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2M16 3.13a4 4 0 0 1 0 7.75M21 21v-2a4 4 0 0 0-3-3.85',
  listings: 'M3 21h18M5 21V7l8-4v18M19 21V11l-6-4',
  enquiries: 'M5 7a4 4 0 1 0 8 0a4 4 0 1 0-8 0M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2M16 3.13a4 4 0 0 1 0 7.75M21 21v-2a4 4 0 0 0-3-3.85',
  projects: 'M3 21h18M5 21V7l8-4v18M19 21V11l-6-4',
  services: 'M12 15a3 3 0 1 0 0-6a3 3 0 0 0 0 6zM12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1',
  members: 'M5 7a4 4 0 1 0 8 0a4 4 0 1 0-8 0M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2M16 3.13a4 4 0 0 1 0 7.75M21 21v-2a4 4 0 0 0-3-3.85',
  approvals: 'M5 12l5 5l10-10',
  tickets: 'M4 6h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4z',
  settings: 'M12 15a3 3 0 1 0 0-6a3 3 0 0 0 0 6zM12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1',
};

export const ADD_ICON: Record<AddItemId, string> = {
  listing: 'M3 21h18M5 21V7l8-4v18M19 21V11l-6-4',
  unit: 'M3 21h18M5 21V7l8-4v18M19 21V11l-6-4',
  customer: 'M5 7a4 4 0 1 0 8 0a4 4 0 1 0-8 0M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2M19 8v6M16 11h6',
  visit: 'M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM16 3v4M8 3v4M4 11h16',
  deal: 'M5 12l5 5l10-10',
  requirement: 'M10 10m-7 0a7 7 0 1 0 14 0a7 7 0 1 0-14 0M21 21l-6-6',
  project: 'M3 21h18M5 21V7l8-4v18M19 21V11l-6-4',
  service: 'M12 15a3 3 0 1 0 0-6a3 3 0 0 0 0 6zM12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1',
  ticket: 'M4 6h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4z',
  member: 'M5 7a4 4 0 1 0 8 0a4 4 0 1 0-8 0M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2M19 8v6M16 11h6',
};

interface PanelDef {
  /** Always 4 entries: Home, two role screens, Settings (bottom bar: 2 + Add + 1 + Menu). The menu at the side: panel-menu.ts. */
  nav: SectionId[];
  add: AddItemId[];
}

const PANELS: Record<AccountRole, PanelDef> = {
  BROKER: { nav: ['home', 'customers', 'listings', 'settings'], add: ['listing', 'customer', 'visit', 'deal'] },
  CUSTOMER: { nav: ['home', 'enquiries', 'listings', 'settings'], add: ['listing', 'requirement'] },
  BUILDER: { nav: ['home', 'projects', 'enquiries', 'settings'], add: ['project', 'unit'] },
  DEVELOPER: { nav: ['home', 'projects', 'enquiries', 'settings'], add: ['project', 'listing'] },
  VENDOR: { nav: ['home', 'services', 'enquiries', 'settings'], add: ['service'] },
  SUPER_ADMIN: { nav: ['home', 'approvals', 'members', 'settings'], add: ['member', 'ticket'] },
  // Which tabs a staff member has comes from his rights (panel-menu.ts).
  STAFF: { nav: ['home', 'members', 'settings'], add: [] },
};
/** Aangan's own property: enquiries and agreements come from its menu, like the tabs of the staff. */
const HOUSE: PanelDef = { nav: ['home', 'enquiries', 'settings'], add: ['listing'] };

/** Sales of a builder's company (Phase 6.4) sells: no project, no unit is added. */
export const panelOf = (member: { role: AccountRole; house?: boolean; team?: { role: string } }): PanelDef => (member.house ? HOUSE : member.team?.role === 'SALES' ? { ...PANELS[member.role], add: ['customer', 'visit'] } : PANELS[member.role]);

/** Path of a section: Home is /app, the others /app/<id>. */
export function sectionPath(id: SectionId): string {
  return id === 'home' ? '/app' : `/app/${id}`;
}

export function isSectionOf(role: AccountRole, id: string): id is SectionId {
  return (PANELS[role].nav as readonly string[]).includes(id);
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0];
  const last = parts[parts.length - 1];
  if (!first || !last) return '';
  const pick = parts.length > 1 ? [first, last] : [first];
  return pick.map((w) => Array.from(w)[0] ?? '').join('').toUpperCase();
}
