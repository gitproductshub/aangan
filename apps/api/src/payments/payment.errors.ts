import { HttpException, HttpStatus } from '@nestjs/common';

export type PaymentCode =
  | 'UPI_WRONG'
  | 'PAYMENT_KEYS_WRONG'
  | 'PAYMENT_KEYS_REFUSED'
  | 'PAYMENT_COMPANY_DOWN'
  | 'PAYMENT_NOT_TESTED'
  // Of the bill of a member (Phase 11.4).
  | 'PAY_SOON'
  | 'PAY_PLAN_GONE'
  | 'PAY_WAITS'
  | 'BILL_NOT_FOUND'
  | 'BILL_CLOSED'
  /** Somebody of the team has looked at it already. */
  | 'BILL_DECIDED'
  /** A message that does not carry the signature of the company (Phase 11.6). */
  | 'PAY_NOT_SIGNED'
  /** Of a paid place (Phase 11.9): not in a demo; not open, or stopped by Super Admin; its own page is not filled in; taken by others; there until it is over. */
  | 'PLACE_DEMO'
  | 'PLACE_GONE'
  | 'PLACE_PAGE'
  | 'PLACE_FULL'
  | 'PLACE_THERE'
  | 'UTR_WRONG'
  | 'UTR_USED';
/** A refusal in our own words; the screen has a line for it (en / hi / gu). */
export const refusePayment = (code: PaymentCode, status = HttpStatus.BAD_REQUEST) => new HttpException({ statusCode: status, code }, status);
