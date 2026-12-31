import { HttpException, HttpStatus } from '@nestjs/common';

export type PaymentCode = 'UPI_WRONG' | 'PAYMENT_KEYS_WRONG' | 'PAYMENT_KEYS_REFUSED' | 'PAYMENT_COMPANY_DOWN' | 'PAYMENT_NOT_TESTED';
/** A refusal in our own words; the screen has a line for it (en / hi / gu). */
export const refusePayment = (code: PaymentCode, status = HttpStatus.BAD_REQUEST) => new HttpException({ statusCode: status, code }, status);
