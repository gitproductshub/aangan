import type { GatewayKeys, PaymentGateway, PaymentMode, PaymentProvider } from '@aangan/validation';

export const PAYMENT_ADAPTERS = Symbol('PAYMENT_ADAPTERS');

/** Which way the money comes now. UPI has no test mode: a test account goes through it without any money. */
export interface PayMethod {
  provider: PaymentProvider;
  mode: PaymentMode;
}
/** "keys" = the company refuses them; "down" = it did not answer. */
export type PaymentProblem = 'keys' | 'down';
export class PaymentError extends Error {
  constructor(
    readonly problem: PaymentProblem,
    message: string,
  ) {
    super(message);
  }
}
/** One company. A new one later = one new adapter; nothing else in Aangan knows which company it is (V5-17). */
export interface PaymentAdapter {
  readonly id: PaymentGateway;
  /** Asks the company something harmless with these keys. Throws PaymentError. */
  check(mode: PaymentMode, keys: GatewayKeys): Promise<void>;
}
