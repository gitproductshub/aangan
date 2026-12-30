import type { StaffRight, StaffScope } from '@aangan/validation';

export interface StaffRoleStandard {
  scope: StaffScope;
  rights: StaffRight[];
}

/**
 * How Aangan came with the 7 roles of the PDF (P1 RBAC): the same as the rows of migration 20261224150000, and the two
 * badges of the Team Lead of 20270201000000 and his "See the screen" of 20270212000000 (a test compares them). For "Reset to default" (owner, 24/12/2026). A role Super Admin made himself has no starting value.
 */
export const STAFF_ROLE_DEFAULTS: Record<string, StaffRoleStandard> = {
  admin: {
    scope: 'ALL',
    rights: [
      'members.view', 'members.phone', 'members.login', 'members.activate', 'members.demo', 'members.suspend', 'listings.approve', 'listings.edit', 'listings.status', 'listings.check',
      'verify.rera', 'verify.vendor', 'tickets.work', 'tickets.lead', 'complaints.work', 'outreach.work', 'content.help', 'content.site', 'finance.view', 'reports.view',
    ],
  },
  lead: {
    scope: 'ALL',
    rights: ['members.view', 'members.phone', 'members.login', 'members.activate', 'members.demo', 'members.suspend', 'tickets.work', 'tickets.lead', 'complaints.work', 'outreach.work', 'reports.view', 'verify.rera', 'verify.vendor', 'members.view_as'],
  },
  support: {
    scope: 'OWN',
    rights: ['members.view', 'members.phone', 'members.login', 'members.activate', 'members.demo', 'members.suspend', 'listings.edit', 'listings.status', 'tickets.work', 'complaints.work', 'outreach.work'],
  },
  verification: { scope: 'ALL', rights: ['members.view', 'listings.approve', 'listings.check', 'verify.rera', 'verify.vendor'] },
  content: { scope: 'ALL', rights: ['content.help', 'content.site'] },
  finance: { scope: 'ALL', rights: ['members.view', 'finance.view'] },
  analyst: { scope: 'ALL', rights: ['reports.view'] },
};
