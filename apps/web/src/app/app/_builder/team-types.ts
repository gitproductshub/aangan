import type { TeamRole } from '@aangan/validation';
import type { Messages } from '../../../i18n/messages';

export interface TeamLine {
  id: string;
  name: string;
  email: string;
  role: TeamRole;
  state: 'IN' | 'INVITED' | 'LATE';
  since: string;
  /** The one who looks may change it: the owner everybody, a manager only Sales. */
  change: boolean;
  me: boolean;
}
export const TEAM_TONE = { IN: 'ok', INVITED: 'warn', LATE: 'off' } as const;

export function teamFail(code: string | undefined, { myTeam: t, projects, otp, admin }: Messages): string {
  switch (code) {
    case 'TEAM_EMAIL':
      return t.wrong.email;
    case 'TEAM_THERE':
      return t.wrong.there;
    case 'TEAM_FULL':
      return t.wrong.full;
    case 'TEAM_PLAN_FULL':
      return t.wrong.plan;
    case 'TEAM_DAY_FULL':
      return t.wrong.day;
    case 'TEAM_SOON':
      return t.wrong.soon;
    case 'TEAM_CHANGED':
    case 'COMPANY_ROLE':
      return t.wrong.changed;
    case 'COMPANY_FIRST':
      return projects.first[0] ?? '';
    case 'NETWORK':
      return otp.network;
    default:
      return admin.failed;
  }
}
