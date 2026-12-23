import type { AccountRole, DeviceKind } from '../generated/prisma/client.js';

export interface ActiveDevice {
  id: string;
  kind: DeviceKind;
  /** When this device was last used (newest session activity). */
  lastUsedAt: Date;
}

/**
 * Which of the member's OTHER devices (logged in right now) must be logged out because `incoming` just logged in
 * (device lock, V5-23). `limit` is the role's number (DeviceLimitService): for a customer all devices together, for
 * everybody else so many phones and so many computers. The device that was used longest ago goes first.
 */
export function devicesToLogOut(role: AccountRole, limit: number, incoming: DeviceKind, others: ActiveDevice[]): ActiveDevice[] {
  const counted = role === 'CUSTOMER' ? [...others] : others.filter((d) => d.kind === incoming);
  counted.sort((a, b) => a.lastUsedAt.getTime() - b.lastUsedAt.getTime());
  // The new device takes one place, so only (limit - 1) of the others may stay.
  return counted.slice(0, Math.max(0, counted.length - (limit - 1)));
}
