import type { LockerPaper } from '@aangan/validation';
import type { BadgeTone } from '../../../components/Chip';
import type { Messages } from '../../../i18n/messages';
import type { AccountRole } from '../../../lib/panel-nav';

/** Answers of apps/api/src/developer/locker.controller.ts. */
export interface PaperFile {
  id: string;
  paper: LockerPaper;
  kind: 'PHOTO' | 'PDF';
  bytes: number;
  at: string;
}
export type DoorState = 'ASKED' | 'AGREED' | 'OPEN' | 'OVER' | 'REFUSED' | 'CLOSED';
interface Door {
  id: string;
  state: DoorState;
  at: string;
  endsAt: string | null;
}
export interface MyDoor extends Door {
  project: { id: string; name: string | null };
  files: PaperFile[];
}
export interface LockerAnswer {
  name: string | null;
  company: string | null;
  papers: LockerPaper[];
  own: boolean;
  door: MyDoor | null;
}
/** Somebody who wants to see the papers; the name is null when the account is not open any more. */
export interface DoorLine extends Door {
  name: string | null;
  phone: string | null;
  role: AccountRole;
  city: string | null;
  looks: number;
  lastLook: string | null;
}
export interface AdminDoor extends DoorLine {
  userId: string;
  project: { id: string; name: string | null };
  company: string | null;
  agreedAt: string | null;
}
/** The name is null when Aangan looked. */
export interface Look {
  id: string;
  name: string | null;
  paper: LockerPaper;
  at: string;
}

/** Who may ask to see papers; staff never. */
export const ASKERS = ['CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR'] as const satisfies AccountRole[];
export const DOOR_TONE: Record<DoorState, BadgeTone> = { ASKED: 'warn', AGREED: 'info', OPEN: 'ok', OVER: 'off', REFUSED: 'bad', CLOSED: 'off' };
export function lockerWrong(code: string | undefined, m: Messages): string {
  const t = m.locker.wrong;
  if (code === 'LOCKER_GONE' || code === 'PROJECT_GONE' || code === 'FILE_GONE') return t.GONE;
  return code === 'LOCKER_CHANGED' ? t.CHANGED : code === 'LOCKER_DAY_FULL' ? t.DAY : t.OTHER;
}
