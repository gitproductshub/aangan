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
/** What a member pays on the page of the company. */
export interface PayPageOrder {
  /** Our own word for it, never used twice: asked again with the same one, the company gives the same page. */
  key: string;
  paise: number;
  /** "Aangan INV-1001". */
  text: string;
  name: string;
  /** Ten digits. Only a company that will not work without it gets it. */
  phone: string;
  /** Where the browser comes back to. */
  backTo: string;
  /** Our address for the messages of the company, where it takes one with the order. */
  messagesTo: string;
  until: Date;
}
export interface PayPageAt {
  ref: string;
  url: string;
}
/** How it stands at the company. "over" = nobody can pay on this page any more. */
export type PayPageState = { state: 'open' | 'over' } | { state: 'paid'; transactionId: string; paise: number };
/** The headers and the untouched body of a message. */
export interface GatewayMessage {
  headers: Record<string, string | string[] | undefined>;
  raw: Buffer;
}
/** One company. A new one later = one new adapter; nothing else in Aangan knows which company it is (V5-17). */
export interface PaymentAdapter {
  readonly id: PaymentGateway;
  /** Asks the company something harmless with these keys. Throws PaymentError. */
  check(mode: PaymentMode, keys: GatewayKeys): Promise<void>;
  open(mode: PaymentMode, keys: GatewayKeys, order: PayPageOrder): Promise<PayPageAt>;
  look(mode: PaymentMode, keys: GatewayKeys, ref: string): Promise<PayPageState>;
  /** Nobody can pay on this page any more. Paid a moment ago = nothing happens; `look` says so. */
  close(mode: PaymentMode, keys: GatewayKeys, ref: string): Promise<void>;
  /** The signature that a real message carries, or null when it is not signed with these keys, or too old. */
  signed(keys: GatewayKeys, message: GatewayMessage, now: number): string | null;
  /** Which of our pages it speaks of; null = something else. */
  about(body: unknown): string | null;
}
