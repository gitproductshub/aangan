import type { Messages } from '../../../i18n/messages';
import type { BadgeTone } from '../../../components/Chip';
import type { MemberListRow } from './member-types';

/** Answers of apps/api/src/admin/demo.controller.ts. */
export const DEMO_ROLES = ['BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR'] as const;
export type DemoRole = (typeof DEMO_ROLES)[number];
export const DEMO_LISTS = ['running', 'ending', 'ended'] as const;
export type DemoList = (typeof DEMO_LISTS)[number];

export interface DemoSetting {
  enabled: boolean;
  start: 'REGISTRATION' | 'APPROVAL';
  platformDays: number;
  /** null = the days of the platform. */
  days: Record<DemoRole, number | null>;
}
export interface DemoOverview {
  setting: DemoSetting;
  /** How Aangan came, for "Reset to default". */
  defaults: DemoSetting;
  summary: { running: number; ending: number; ended: number; waiting: number; hadDemo: number; becameActive: number };
}
export interface DemoRow extends MemberListRow {
  demoEndsAt: string | null;
  ownDays: boolean;
}
export interface DemoApplyPreview {
  longer: number;
  shorter: number;
  same: number;
  own: number;
  wouldEnd: number;
}
export interface InviteRow {
  id: string;
  code: string;
  role: DemoRole;
  days: number;
  maxUses: number;
  uses: number;
  note: string | null;
  expiresAt: string;
  createdAt: string;
  state: 'OPEN' | 'USED_UP' | 'OVER' | 'ENDED';
}

export const INVITE_TONE: Record<InviteRow['state'], BadgeTone> = { OPEN: 'ok', USED_UP: 'info', OVER: 'off', ENDED: 'off' };
export const roleName = (m: Messages, role: DemoRole) => m.panel.role[role];
/** "ABCDE FGHJK": easier to read out on the phone; the box takes it with or without the space. */
export const inviteText = (code: string) => code.replace(/(.{5})(.{5})/, '$1 $2');
