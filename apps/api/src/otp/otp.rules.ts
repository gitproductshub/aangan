// OTP rules (V5-20, V4-10, V5-24). Change only with an owner decision.
export const OTP_RULES = {
  digits: 6,
  validMs: 5 * 60_000,
  resendAfterMs: 30_000,
  /**
   * Codes per address per hour (owner rule 17 Dec, wins over V5-20's 5): email 10 (no cost per mail), SMS 5 (each SMS
   * costs). A code that was typed in correctly does not count: only unused codes do, so real members never meet it.
   */
  perHour: { EMAIL: 10, SMS: 5 },
  maxWrong: 5,
  lockMs: 15 * 60_000,
  /** After a correct code, the next step (login / registration) must use the result within this time. */
  proofValidMs: 10 * 60_000,
} as const;
