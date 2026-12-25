import type { RegisterRole } from '@aangan/validation';

/** Role icons, in REGISTER_ROLES order (locked roleIcons). */
export const ROLE_ICONS: Record<RegisterRole, string> = {
  customer: 'M5 12l-2 0l9-9l9 9l-2 0M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7M9 21v-6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v6',
  broker: 'M3 9a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13a20 20 0 0 0 18 0',
  builder: 'M3 21h18M5 21V7l8-4v18M19 21V11l-6-4M9 9v.01M9 12v.01M9 15v.01M9 18v.01',
  developer: 'M3 20h18M5 20l4-9l4 5l3-4l3 8M9 6a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
  vendor:
    'M3 21h18M3 7l2-4h14l2 4zM3 7v1a3 3 0 0 0 6 0a3 3 0 0 0 6 0a3 3 0 0 0 6 0V7M5 21V11M19 21V11M9 21v-4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v4',
};
