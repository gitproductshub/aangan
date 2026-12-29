/** The number of the last error our server gave on this device: "Report a problem" sends it along (Common p4; Phase 9.2). */
const FRESH_MS = 15 * 60_000;
let last: { id: string; at: number } | null = null;

export function noteError(status: number, error: { code?: string; errorId?: unknown }): void {
  if (status >= 500 && typeof error.errorId === 'string') last = { id: error.errorId, at: Date.now() };
}
/** Only one that just happened belongs to what he writes now. */
export const lastError = (): string | undefined => (last && Date.now() - last.at < FRESH_MS ? last.id : undefined);
