import type { AccountRole, DeviceKind } from '../generated/prisma/client.js';

/**
 * Device lock (V5-23). Business roles and Super Admin / staff: 1 phone + 1 computer at a time. Customer: 2 devices of
 * any kind. Super Admin can change the numbers later (Part 10, role-wise device limit); until then these defaults.
 */
export interface DeviceLimits {
  /** Most devices of one kind at a time (business roles, admin, staff). */
  perKind: number | null;
  /** Most devices in all (customer). */
  total: number | null;
}

export function deviceLimits(role: AccountRole): DeviceLimits {
  return role === 'CUSTOMER' ? { perKind: null, total: 2 } : { perKind: 1, total: null };
}

export interface ActiveDevice {
  id: string;
  kind: DeviceKind;
  /** When this device was last used (newest session activity). */
  lastUsedAt: Date;
}

/**
 * Which of the member's OTHER devices (logged in right now) must be logged out because `incoming` just logged in.
 * The device that was used longest ago goes first.
 */
export function devicesToLogOut(role: AccountRole, incoming: DeviceKind, others: ActiveDevice[]): ActiveDevice[] {
  const limits = deviceLimits(role);
  const oldestFirst = [...others].sort((a, b) => a.lastUsedAt.getTime() - b.lastUsedAt.getTime());
  const out: ActiveDevice[] = [];
  if (limits.perKind !== null) {
    const same = oldestFirst.filter((d) => d.kind === incoming);
    // The new device takes one place, so only (limit - 1) of the same kind may stay.
    out.push(...same.slice(0, Math.max(0, same.length - (limits.perKind - 1))));
  }
  if (limits.total !== null) {
    const staying = oldestFirst.filter((d) => !out.includes(d));
    out.push(...staying.slice(0, Math.max(0, staying.length - (limits.total - 1))));
  }
  return out;
}
