/** Emergency switches of Super Admin (Phase 10.6): something is closed for everybody; one line says it, whatever screen asked. */
export const CLOSED_EVENT = 'aangan:closed-now';
export const CLOSED_NOW = ['READ_ONLY', 'LISTING_OFF', 'SIGNUP_OFF', 'GOOGLE_OFF'] as const;
export type ClosedNow = (typeof CLOSED_NOW)[number];
/** What he wrote for others has a word of Super Admin's list in it (Phase 10.10): said in the same way on every form, with the word. */
export const WORD_EVENT = 'aangan:word';
